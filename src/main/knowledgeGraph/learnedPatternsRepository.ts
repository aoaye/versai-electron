import { randomUUID } from 'node:crypto'
import type { Database } from 'better-sqlite3'
import { getSqlite } from '../../db/db'
import {
  classifyRecencyBucket,
  computeSeasonalDecayScore,
  evaluateLivePatternHint,
  type LearnedPatternEvidence,
  type LearnedPatternKind,
  type LearnedPatternRecord,
  type LivePatternHint
} from '../../shared/serviceReview/learnedPatterns'

interface LearnedPatternRow {
  id: string
  pattern_key: string
  kind: LearnedPatternKind
  subject_key: string
  subject_label: string
  value_key: string
  value_label: string
  recency_bucket: 'active' | 'recent_weeks' | 'archive'
  recurrence_count: number
  seasonal_score: number
  valid_from: number
  valid_until: number | null
  override_value: string | null
  dismissed_at: number | null
  evidence_json: string
  updated_at: number
}

function parseEvidence(raw: string): LearnedPatternEvidence[] {
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is LearnedPatternEvidence =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as LearnedPatternEvidence).serviceRunId === 'string' &&
        typeof (item as LearnedPatternEvidence).label === 'string' &&
        typeof (item as LearnedPatternEvidence).observedAtMs === 'number'
    )
  } catch {
    return []
  }
}

function mapRow(row: LearnedPatternRow, nowMs: number = Date.now()): LearnedPatternRecord {
  const evidence = parseEvidence(row.evidence_json)
  const timestamps = evidence.map((e) => e.observedAtMs)
  const latestMs = timestamps.length > 0 ? Math.max(...timestamps) : row.valid_from
  const recencyBucket = classifyRecencyBucket(latestMs, nowMs)
  const seasonalScore =
    timestamps.length > 0 ? computeSeasonalDecayScore(timestamps, nowMs) : row.seasonal_score
  return {
    id: row.id,
    patternKey: row.pattern_key,
    kind: row.kind,
    subjectKey: row.subject_key,
    subjectLabel: row.subject_label,
    valueKey: row.value_key,
    valueLabel: row.value_label,
    recencyBucket,
    recurrenceCount: row.recurrence_count,
    seasonalScore,
    validFrom: row.valid_from,
    validUntil: row.valid_until,
    overrideValue: row.override_value,
    dismissedAt: row.dismissed_at,
    evidence,
    updatedAt: row.updated_at
  }
}

export interface RecordPatternObservationInput {
  kind: LearnedPatternKind
  subjectKey: string
  subjectLabel: string
  valueKey: string
  valueLabel: string
  evidence: LearnedPatternEvidence
  nowMs?: number
}

const SINGLE_VALUED_PREFERENCE_KINDS = new Set<LearnedPatternKind>([
  'speaker_translation',
  'spelling_correction',
  'opening_passage'
])

/**
 * Records a learned preference/pattern observation.
 * - For single-valued preferences, closes `valid_until = nowMs` on prior active rows without erasing history.
 * - Multi-valued kinds (`theme_cooccurrence`, `custom_term`) keep sibling values active.
 * - Preserves `dismissed_at` on the same `(kind, subjectKey, valueKey)` across restarts.
 */
export function recordLearnedPatternObservation(
  input: RecordPatternObservationInput,
  db: Database = getSqlite()
): LearnedPatternRecord {
  const nowMs = input.nowMs ?? Date.now()
  const patternKey = `${input.kind}:${input.subjectKey}:${input.valueKey}`

  return db.transaction(() => {
    const activeForSubject = db
      .prepare<[LearnedPatternKind, string], LearnedPatternRow>(
        `SELECT * FROM kg_learned_patterns
         WHERE kind = ? AND subject_key = ? AND valid_until IS NULL
         ORDER BY updated_at DESC`
      )
      .all(input.kind, input.subjectKey)

    const matchingActive = activeForSubject.find((row) => row.value_key === input.valueKey)

    // Close any different active preference for single-valued kinds without deleting retained history.
    if (SINGLE_VALUED_PREFERENCE_KINDS.has(input.kind)) {
      for (const row of activeForSubject) {
        if (row.value_key !== input.valueKey) {
          db.prepare(
            `UPDATE kg_learned_patterns SET valid_until = ?, updated_at = ? WHERE id = ?`
          ).run(nowMs, nowMs, row.id)
        }
      }
    }

    if (matchingActive) {
      const existingEvidence = parseEvidence(matchingActive.evidence_json)
      const deduped = existingEvidence.some(
        (e) =>
          e.serviceRunId === input.evidence.serviceRunId &&
          e.observedAtMs === input.evidence.observedAtMs
      )
        ? existingEvidence
        : [...existingEvidence, input.evidence].slice(-64)
      const timestamps = deduped.map((e) => e.observedAtMs)
      const latestMs = Math.max(...timestamps, input.evidence.observedAtMs)
      const bucket = classifyRecencyBucket(latestMs, nowMs)
      const score = computeSeasonalDecayScore(timestamps, nowMs)

      db.prepare(
        `UPDATE kg_learned_patterns
         SET subject_label = ?, value_label = ?, recency_bucket = ?, recurrence_count = ?,
             seasonal_score = ?, evidence_json = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        input.subjectLabel,
        input.valueLabel,
        bucket,
        deduped.length,
        score,
        JSON.stringify(deduped),
        nowMs,
        matchingActive.id
      )

      const updated = db
        .prepare<[string], LearnedPatternRow>('SELECT * FROM kg_learned_patterns WHERE id = ?')
        .get(matchingActive.id)!
      return mapRow(updated, nowMs)
    }

    // Check if this exact patternKey was previously dismissed so dismissal persists across restarts.
    const priorDismissed = db
      .prepare<[string], { dismissed_at: number | null }>(
        `SELECT dismissed_at FROM kg_learned_patterns
         WHERE pattern_key = ? AND dismissed_at IS NOT NULL
         ORDER BY dismissed_at DESC LIMIT 1`
      )
      .get(patternKey)

    const id = randomUUID()
    const evidence = [input.evidence]
    const bucket = classifyRecencyBucket(input.evidence.observedAtMs, nowMs)
    const score = computeSeasonalDecayScore([input.evidence.observedAtMs], nowMs)

    db.prepare(
      `INSERT INTO kg_learned_patterns (
         id, pattern_key, kind, subject_key, subject_label, value_key, value_label,
         recency_bucket, recurrence_count, seasonal_score, valid_from, valid_until,
         override_value, dismissed_at, evidence_json, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)`
    ).run(
      id,
      patternKey,
      input.kind,
      input.subjectKey,
      input.subjectLabel,
      input.valueKey,
      input.valueLabel,
      bucket,
      1,
      score,
      input.evidence.observedAtMs,
      priorDismissed?.dismissed_at ?? null,
      JSON.stringify(evidence),
      nowMs
    )

    const inserted = db
      .prepare<[string], LearnedPatternRow>('SELECT * FROM kg_learned_patterns WHERE id = ?')
      .get(id)!
    return mapRow(inserted, nowMs)
  })()
}

export function listLearnedPatterns(
  options?: { includeHistorical?: boolean; includeDismissed?: boolean; nowMs?: number },
  db: Database = getSqlite()
): LearnedPatternRecord[] {
  const nowMs = options?.nowMs ?? Date.now()
  const clauses: string[] = []
  if (!options?.includeHistorical) clauses.push('valid_until IS NULL')
  if (!options?.includeDismissed) clauses.push('dismissed_at IS NULL')
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
  const rows = db
    .prepare<[], LearnedPatternRow>(
      `SELECT * FROM kg_learned_patterns ${where} ORDER BY updated_at DESC LIMIT 200`
    )
    .all()
  return rows
    .map((row) => mapRow(row, nowMs))
    .sort((a, b) => b.seasonalScore - a.seasonalScore || b.updatedAt - a.updatedAt)
}

export function overrideLearnedPattern(
  patternId: string,
  overrideValue: string | null,
  db: Database = getSqlite()
): boolean {
  const clean = overrideValue ? overrideValue.trim().slice(0, 120) || null : null
  const result = db
    .prepare('UPDATE kg_learned_patterns SET override_value = ?, updated_at = ? WHERE id = ?')
    .run(clean, Date.now(), patternId)
  return result.changes === 1
}

export function dismissLearnedPattern(patternId: string, db: Database = getSqlite()): boolean {
  const nowMs = Date.now()
  const row = db
    .prepare<[string], { pattern_key: string }>(
      'SELECT pattern_key FROM kg_learned_patterns WHERE id = ?'
    )
    .get(patternId)
  if (!row) return false
  const result = db
    .prepare(
      'UPDATE kg_learned_patterns SET dismissed_at = ?, updated_at = ? WHERE pattern_key = ?'
    )
    .run(nowMs, nowMs, row.pattern_key)
  return result.changes > 0
}

/**
 * Privacy removal: strips evidence belonging to a deleted/purged service run.
 * Patterns whose only evidence came from that run are removed cleanly.
 */
export function purgeLearnedPatternEvidenceForRun(
  serviceRunId: string,
  nowMs: number = Date.now(),
  db: Database = getSqlite()
): { removedPatterns: number; updatedPatterns: number } {
  let removedPatterns = 0
  let updatedPatterns = 0

  db.transaction(() => {
    const rows = db.prepare<[], LearnedPatternRow>('SELECT * FROM kg_learned_patterns').all()
    for (const row of rows) {
      const evidence = parseEvidence(row.evidence_json)
      const remaining = evidence.filter((e) => e.serviceRunId !== serviceRunId)
      if (remaining.length === evidence.length) continue
      if (remaining.length === 0) {
        db.prepare('DELETE FROM kg_learned_patterns WHERE id = ?').run(row.id)
        removedPatterns += 1
      } else {
        const timestamps = remaining.map((e) => e.observedAtMs)
        const latestMs = Math.max(...timestamps)
        db.prepare(
          `UPDATE kg_learned_patterns
           SET recency_bucket = ?, recurrence_count = ?, seasonal_score = ?,
               evidence_json = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          classifyRecencyBucket(latestMs, nowMs),
          remaining.length,
          computeSeasonalDecayScore(timestamps, nowMs),
          JSON.stringify(remaining),
          nowMs,
          row.id
        )
        updatedPatterns += 1
      }
    }
  })()

  return { removedPatterns, updatedPatterns }
}

/**
 * Projects retained service run evidence (linked speakers, opening passage, themes/series)
 * into `kg_learned_patterns` during the VRS-433 knowledge graph projection pass.
 */
export function projectLearnedPatternsForRun(
  db: Database,
  runId: string,
  input: {
    title: string
    series: string | null
    observedAtMs: number
    evidence: ReadonlyArray<{
      kind: 'speaker' | 'scripture' | 'theme' | 'song'
      key: string
      label: string
    }>
    nowMs?: number
  }
): void {
  const nowMs = input.nowMs ?? Date.now()
  const speakers = input.evidence.filter((e) => e.kind === 'speaker')
  const firstScripture = input.evidence.find((e) => e.kind === 'scripture')
  const themes = input.evidence.filter((e) => e.kind === 'theme')

  if (speakers.length > 0 && firstScripture) {
    const primarySpeaker = speakers[0]!
    recordLearnedPatternObservation(
      {
        kind: 'opening_passage',
        subjectKey: primarySpeaker.key,
        subjectLabel: primarySpeaker.label,
        valueKey: firstScripture.key,
        valueLabel: firstScripture.label,
        evidence: {
          serviceRunId: runId,
          label: input.title || runId,
          observedAtMs: input.observedAtMs
        },
        nowMs
      },
      db
    )
  }

  if (input.series?.trim() && themes.length > 0) {
    const seriesName = input.series.trim()
    for (const theme of themes.slice(0, 3)) {
      recordLearnedPatternObservation(
        {
          kind: 'theme_cooccurrence',
          subjectKey: `series:${seriesName.toLowerCase()}`,
          subjectLabel: seriesName,
          valueKey: theme.key,
          valueLabel: theme.label,
          evidence: {
            serviceRunId: runId,
            label: input.title || runId,
            observedAtMs: input.observedAtMs
          },
          nowMs
        },
        db
      )
    }
  }
}

/**
 * Evaluates a quiet advisory live hint for a verified active speaker and installed translations.
 * Queries indexed rows for that speaker only and recomputes seasonal decay at evaluation time.
 */
export function evaluateQuietLivePatternHint(
  input: {
    activeSpeakerPersonId: string | null | undefined
    speakerVerified: boolean
    installedTranslationIds: readonly string[]
    nowMs?: number
  },
  db: Database = getSqlite()
): LivePatternHint | null {
  const personId = input.activeSpeakerPersonId?.trim()
  if (!personId || !input.speakerVerified) return null
  const nowMs = input.nowMs ?? Date.now()
  const rows = db
    .prepare<[string], LearnedPatternRow>(
      `SELECT * FROM kg_learned_patterns
       WHERE subject_key = ? AND valid_until IS NULL AND dismissed_at IS NULL`
    )
    .all(personId)
  const activePatterns = rows.map((row) => mapRow(row, nowMs))
  return evaluateLivePatternHint({
    activeSpeakerPersonId: personId,
    speakerVerified: input.speakerVerified,
    installedTranslationIds: input.installedTranslationIds,
    patterns: activePatterns
  })
}
