import type { Database } from 'better-sqlite3'
import { normalizeBookAlias } from '../../shared/bookAliasNormalization'
import { DEFAULT_BOOK_NAMES } from '../../shared/englishBookNames'
import { parseReference, type BookResolver } from '../../shared/scriptureReference'
import {
  agendaItemDisplayedPayloadSchema,
  songBoundaryPayloadSchema
} from '../../shared/serviceEvents'
import { SERMON_TOPIC_TAXONOMY } from '../../shared/serviceUnderstanding/topic/types'
import { resolveCurrentAssignments } from '../../shared/speakerIdentity/currentAssignments'
import type { SpeakerAssignment } from '../../shared/speakerIdentity/speakerAssignment'

export interface ContextEvidence {
  kind: 'speaker' | 'scripture' | 'theme' | 'song'
  key: string
  label: string
  startServiceUs: number | null
  sourceId: string
  chapter?: string
  book?: string
}

const MAX_EVENTS = 1024
const MAX_REFERENCES = 2048
const MAX_ASSIGNMENTS = 2048
const books = new Map(
  DEFAULT_BOOK_NAMES.map((bookName, i) => [
    normalizeBookAlias(bookName),
    { bookName, bookNumber: i + 1 }
  ])
)
books.set('psalm', books.get('psalms')!)

export function bookResolver(db: Database): BookResolver {
  const alias = db.prepare<[string], { position: number }>(`
    SELECT DISTINCT b.position FROM book_aliases a JOIN canon_books b ON b.book_id = a.book_id
    WHERE b.canon_id = 'PROTESTANT' AND a.normalised_alias = ? LIMIT 2`)
  const resolve: BookResolver = (part) => {
    const key = normalizeBookAlias(part)
    const exact = books.get(key)
    if (exact) return exact
    const hits = alias.all(key)
    if (hits.length !== 1) return null
    const bookNumber = hits[0]!.position
    const bookName = DEFAULT_BOOK_NAMES[bookNumber - 1]
    return bookName ? { bookName, bookNumber } : null
  }
  return resolve
}

export function scriptureReader(db: Database) {
  const resolve = bookResolver(db)
  const lastVerse = db.prepare<[number, number], { verse: number }>(`
    SELECT v.verse FROM canon_books b JOIN canonical_verses v ON v.book_id = b.book_id
    WHERE b.canon_id = 'PROTESTANT' AND b.position = ? AND v.chapter = ?
    ORDER BY v.verse DESC LIMIT 1`)
  const seeded = db.prepare('SELECT 1 FROM canonical_verses LIMIT 1').get()
  return (
    title: string,
    sourceId: string,
    startServiceUs: number,
    remaining: number
  ): ContextEvidence[] => {
    const reference = title
      .replace(/\s*\([^()]*\)$/, '')
      .replace(/[–—]/g, '-')
      .trim()
    const cross = reference.match(/^(.*?\d+:\d+)\s*-\s*(\d+):(\d+)$/)
    const segments = parseReference(cross?.[1] ?? reference, resolve)
    if (!segments || (cross && segments.length !== 1)) return []
    const result: ContextEvidence[] = []
    for (const segment of segments) {
      const { bookName: book, bookNumber } = segment
      const endChapter = cross ? Number(cross[2]) : segment.chapter
      if (!Number.isInteger(segment.chapter) || endChapter < segment.chapter || endChapter > 150)
        return []
      for (let n = segment.chapter; n <= endChapter; n++) {
        const chapter = `${book} ${n}`
        const last = lastVerse.get(bookNumber, n)?.verse
        if (seeded && !last) return []
        if (segment.start == null) {
          result.push({
            kind: 'scripture',
            key: chapter,
            label: chapter,
            book,
            sourceId,
            startServiceUs
          })
          continue
        }
        const start = n === segment.chapter ? segment.start : 1
        const end = cross ? (n === endChapter ? Number(cross[3]) : last) : segment.end
        // Never iterate unchecked numeric ranges from event JSON.
        if (
          !end ||
          end < start ||
          end > (last ?? 176) ||
          result.length + end - start + 1 > remaining
        )
          return []
        for (let v = start; v <= end; v++) {
          const label = `${chapter}:${v}`
          result.push({
            kind: 'scripture',
            key: label,
            label,
            chapter,
            book,
            sourceId,
            startServiceUs
          })
        }
      }
    }
    return result.length <= remaining ? result : []
  }
}

interface Display {
  id: string
  event_type: string
  start_ms: number
  payload_json: string
}

function displays(db: Database, runId: string): ContextEvidence[] {
  const rows = db
    .prepare<[string, string, number], Display>(
      `
    SELECT id, event_type, start_ms, payload_json FROM service_events
    WHERE service_run_id = ? AND data_level = 'FACTUAL'
      AND event_type IN ('AGENDA_ITEM_DISPLAYED','SONG_STARTED')
      AND length(payload_json) <= 8192 AND id NOT IN (
        SELECT supersedes_event_id FROM service_events WHERE service_run_id = ?
          AND supersedes_event_id IS NOT NULL AND data_level = 'FACTUAL')
    ORDER BY sequence LIMIT ?`
    )
    .all(runId, runId, MAX_EVENTS)
  const result: ContextEvidence[] = []
  const songs = new Set<string>()
  let readScripture: ReturnType<typeof scriptureReader> | undefined
  let remaining = MAX_REFERENCES
  for (const row of rows) {
    let raw: unknown
    try {
      raw = JSON.parse(row.payload_json)
    } catch {
      continue
    }
    const payload =
      row.event_type === 'SONG_STARTED'
        ? songBoundaryPayloadSchema.safeParse(raw)
        : agendaItemDisplayedPayloadSchema.safeParse(raw)
    if (!payload.success) continue
    const { data } = payload
    const title = data.title?.trim()
    if (!title || title.length > 256 || /[\r\n]/.test(title)) continue
    const startServiceUs = row.start_ms * 1000
    const type = 'itemType' in data ? data.itemType : 'song'
    if (type === 'scripture' && remaining) {
      readScripture ??= scriptureReader(db)
      const entries = readScripture(title, row.id, startServiceUs, remaining)
      result.push(...entries)
      remaining -= entries.length
    } else if (type === 'song') {
      // A take can emit both the agenda display and the song boundary.
      const id = JSON.stringify([data.itemId, startServiceUs])
      if (songs.has(id)) continue
      songs.add(id)
      result.push({
        kind: 'song',
        key: title.toLowerCase(),
        label: title,
        sourceId: row.id,
        startServiceUs
      })
    }
  }
  return result
}

function speakers(db: Database, runId: string): ContextEvidence[] {
  const current = db
    .prepare<
      [string],
      { id: string; recording_id: string; status: string; ended_at: number | null }
    >(
      `
    SELECT id, recording_id, status, ended_at FROM diarization_runs
    WHERE service_run_id = ? AND version_status = 'CURRENT' LIMIT 2`
    )
    .all(runId)
  const run = current[0]
  if (
    current.length !== 1 ||
    !run ||
    run.status !== 'COMPLETE' ||
    !run.ended_at ||
    !run.recording_id.trim()
  )
    return []

  // Preserve unlinked tips until after turn precedence has been applied.
  type AssignmentRow = Omit<SpeakerAssignment, 'createdAt'> & { createdAt: number }
  const assignments = db
    .prepare<[string, string, number], AssignmentRow>(
      `
    SELECT id, service_run_id AS serviceRunId, diarization_run_id AS diarizationRunId,
      service_participant_id AS serviceParticipantId, scope, speaker_cluster_id AS speakerClusterId,
      speaker_turn_id AS speakerTurnId, supersedes_assignment_id AS supersedesAssignmentId,
      source, accepted_from_suggestion_id AS acceptedFromSuggestionId,
      NULL AS reviewerNoteExcerpt, created_at AS createdAt
    FROM speaker_assignments WHERE service_run_id = ? AND diarization_run_id = ?
    ORDER BY created_at, rowid LIMIT ?`
    )
    .all(runId, run.id, MAX_ASSIGNMENTS + 1)
  // A truncated chain might resurrect a corrected identity.
  if (!assignments.length || assignments.length > MAX_ASSIGNMENTS) return []
  const clusters = new Map<string, string>()
  const turns = new Map<string, string>()
  const currentAssignments = resolveCurrentAssignments(
    assignments.map((row) => ({ ...row, createdAt: new Date(row.createdAt * 1000) }))
  )
  for (const a of currentAssignments) {
    if (a.scope === 'CLUSTER' && a.speakerClusterId)
      clusters.set(a.speakerClusterId, a.serviceParticipantId)
    if (a.scope === 'TURN' && a.speakerTurnId) turns.set(a.speakerTurnId, a.serviceParticipantId)
  }
  const participants = db
    .prepare<[string, number], { id: string; key: string; label: string }>(
      `
    SELECT s.id, p.id AS key, p.display_name AS label FROM service_participants s
    JOIN persons p ON p.id=s.person_id AND p.status='ACTIVE' AND p.merged_into_person_id IS NULL
    WHERE s.service_run_id=? AND s.kind='PERSON_LINKED' LIMIT ?`
    )
    .all(runId, MAX_ASSIGNMENTS)
  const linked = new Map(participants.map((p) => [p.id, p]))
  const rows = db
    .prepare<
      [string, string, string],
      { id: string; cluster: string | null; start: number | null }
    >(
      `
    SELECT t.id, c.id AS cluster, t.start_service_us AS start FROM speaker_turns t
    LEFT JOIN speaker_clusters c ON c.id=t.speaker_cluster_id AND c.diarization_run_id=t.diarization_run_id
    WHERE t.service_run_id=? AND t.diarization_run_id=? AND t.recording_id=? AND t.stale=0
      AND (t.start_service_us IS NULL OR t.start_service_us BETWEEN 0 AND 9007199254740991)
    ORDER BY t.start_service_us IS NULL,t.start_service_us,t.id LIMIT 4096`
    )
    .all(runId, run.id, run.recording_id)
  // Use one evidence link per person, preferring the earliest timed turn.
  const firstTurn = new Map<string, ContextEvidence>()
  for (const row of rows) {
    const participant = turns.get(row.id) ?? (row.cluster && clusters.get(row.cluster))
    const person = participant && linked.get(participant)
    if (person && !firstTurn.has(person.key))
      firstTurn.set(person.key, {
        kind: 'speaker',
        key: person.key,
        label: person.label,
        sourceId: row.id,
        startServiceUs: row.start
      })
  }
  return [...firstTurn.values()]
}

function themes(db: Database, runId: string): ContextEvidence[] {
  const rows = db
    .prepare<[string], { id: string; taxonomy_id: string; start_service_us: number }>(
      `
    SELECT id,taxonomy_id,start_service_us FROM topic_occurrences
    WHERE version_id = (SELECT id FROM topic_detection_versions
      WHERE service_run_id = ? AND status='CURRENT' ORDER BY version DESC LIMIT 1)
    ORDER BY sequence LIMIT 512`
    )
    .all(runId)
  const result: ContextEvidence[] = []
  for (const row of rows) {
    const topic = SERMON_TOPIC_TAXONOMY.find((t) => t.id === row.taxonomy_id)
    if (topic)
      result.push({
        kind: 'theme',
        key: topic.id,
        label: topic.label,
        sourceId: row.id,
        startServiceUs: row.start_service_us
      })
  }
  return result
}

/** Caller checks retention and visibility inside the same projection transaction. */
export function readContextEvidence(db: Database, runId: string): ContextEvidence[] {
  return [...displays(db, runId), ...speakers(db, runId), ...themes(db, runId)].filter(
    (e) =>
      e.startServiceUs === null || (Number.isSafeInteger(e.startServiceUs) && e.startServiceUs >= 0)
  )
}
