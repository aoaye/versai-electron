import { z } from 'zod'
import {
  DOCUMENT_RECOVERY_MAX_BYTES,
  type DocumentRecoveryDraft
} from '../../../shared/documentSessionRecovery'
import {
  buildPersistedStructureFromLyrics,
  remapPersistedStructureIds,
  type PersistedSongStructure,
  type SongEditorDocument
} from '../../../shared/songModel'

export interface SongRecoveryDraft {
  document: SongEditorDocument
  pendingLyrics: string | null
}

const id = z.string().min(1).max(128)
const maxControls = 4096
const text = z.string().nullable()
const index = z.int().nonnegative()
const performance = z
  .object({
    concertKey: z.string().optional(),
    tempoBpm: z.number().optional(),
    timeSignature: z.string().optional(),
    bars: z.number().optional(),
    cue: z.string().optional()
  })
  .optional()
const note = z.object({
  root: z.literal([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
  accidental: z.enum(['#', 'b']).nullable()
})
const lyricReview = z.object({
  original: z.string(),
  recording: z
    .object({
      source: z.string(),
      cues: z.array(
        z.object({
          startMs: z.number(),
          endMs: z.number(),
          lines: z.array(z.string()),
          words: z.array(z.object({ text: z.string(), startMs: z.number(), index })).optional(),
          pausesMs: z.array(z.number()).optional()
        })
      ),
      playbackPath: z.string().optional(),
      mediaUrl: z.string().optional(),
      youtubeId: z.string().optional()
    })
    .optional(),
  reference: z.string().optional(),
  attribution: z.string().optional(),
  notes: z.array(
    z.object({
      text: z.string(),
      role: z.enum(['leader', 'congregation', 'backing', 'omit', 'section']),
      row: index
    })
  ),
  lastReviewDurationMs: z.number().optional()
})

const projections = { projectedLyrics: text, projectedVerseArrangement: text }
const structureSchema: z.ZodType<PersistedSongStructure> = z.object({
  version: z.object({
    id,
    songId: id,
    createdAt: z.iso.datetime().transform((value) => new Date(value)),
    meta: z.object({
      originalKey: text,
      defaultKey: text,
      tempoBpm: z.number().nullable(),
      timeSignature: text,
      label: text
    }),
    ...projections
  }),
  definitions: z.array(
    z.object({
      id,
      songVersionId: id,
      type: z.enum(['verse', 'chorus', 'bridge', 'tag', 'outro']),
      label: z.string(),
      contentHash: z.string(),
      ordinal: index,
      orderedLineIds: z.array(id)
    })
  ),
  lines: z.array(
    z.object({
      id,
      definitionId: id,
      ordinal: index,
      displayText: z.string(),
      matchingText: z.string()
    })
  ),
  occurrences: z.array(
    z.object({
      id,
      arrangementId: id,
      definitionId: id,
      position: index,
      parseIndex: index,
      label: z.string(),
      performance
    })
  ),
  arrangements: z
    .array(
      z.object({
        id,
        songVersionId: id,
        name: z.string(),
        isDefault: z.boolean(),
        orderedOccurrenceIds: z.array(id),
        performance
      })
    )
    .min(1),
  chords: z.array(
    z.object({
      id,
      lineId: id,
      anchor: z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('lyric_range'), startOffset: index, endOffset: index }),
        z.object({ kind: z.literal('line_boundary'), position: z.enum(['before', 'after']) }),
        z.object({ kind: z.literal('beat'), beat: z.number(), measure: z.number().nullish() })
      ]),
      chord: note.extend({
        quality: z.string(),
        extensions: z.array(z.string()),
        bass: note.nullable(),
        sourceToken: z.string(),
        status: z.enum(['ok', 'unsupported', 'ambiguous']),
        warning: z.string().optional()
      })
    })
  ),
  lyricReview: lyricReview.nullish(),
  projectionSlideGroups: z.array(z.object({ sourceSpanIds: z.array(id) })).nullish()
})

// Verify references before remapping. A short list of repeated section references
// can otherwise expand a small payload into a very large editor or projection.
function validStructure(s: PersistedSongStructure): boolean {
  for (const rows of [s.definitions, s.lines, s.arrangements, s.occurrences, s.chords]) {
    if (new Set(rows.map((row) => row.id)).size !== rows.length) return false
  }
  const lines = new Map(s.lines.map((line) => [line.id, line]))
  const chords = new Map<string, number>()
  for (const { lineId, anchor } of s.chords) {
    chords.set(lineId, 1 + (chords.get(lineId) ?? 0))
    const line = lines.get(lineId)
    if (!line) return false
    if (
      anchor.kind === 'lyric_range' &&
      (anchor.endOffset < anchor.startOffset || anchor.endOffset > line.displayText.length)
    )
      return false
  }
  const occurrences = new Map(s.occurrences.map((o) => [o.id, o]))
  const sizes = new Map<string, { size: number; controls: number }>()
  for (const def of s.definitions) {
    if (def.songVersionId !== s.version.id) return false
    let size = 0
    let controls = 1
    for (const lineId of def.orderedLineIds) {
      const line = lines.get(lineId)
      if (line?.definitionId !== def.id) return false
      size += line.displayText.length + 1
      controls += 1 + (chords.get(lineId) ?? 0)
      lines.delete(lineId)
    }
    sizes.set(def.id, { size, controls })
  }
  if (lines.size > 0) return false
  let expanded = 0
  let controls = 0
  for (const arrangement of s.arrangements) {
    if (arrangement.songVersionId !== s.version.id) return false
    for (const occurrenceId of arrangement.orderedOccurrenceIds) {
      const occurrence = occurrences.get(occurrenceId)
      if (occurrence?.arrangementId !== arrangement.id) return false
      const size = sizes.get(occurrence.definitionId)
      if (size === undefined) return false
      controls += size.controls
      if (controls > maxControls) return false
      expanded += size.size + 1
      if (expanded > DOCUMENT_RECOVERY_MAX_BYTES) return false
      occurrences.delete(occurrenceId)
    }
  }
  return occurrences.size === 0
}

const current = z.object({
  version: z.literal(1),
  document: z.object({
    title: z.string(),
    artist: text,
    composer: text,
    tags: z.array(z.string()),
    isFavorite: z.boolean(),
    structure: structureSchema.refine(validStructure),
    ...projections
  }),
  pendingLyrics: text
})

const legacy = z.object({
  title: z.string(),
  artist: text.optional(),
  composer: text.optional(),
  lyrics: text.optional(),
  verseArrangement: text.optional(),
  isFavorite: z.boolean().optional(),
  tags: z.array(z.object({ name: z.string() })).optional()
})

export function serializeSongRecoveryDraft(
  document: SongEditorDocument,
  pendingLyrics: string | null
): DocumentRecoveryDraft {
  return {
    kind: 'song',
    title: document.title,
    payload: JSON.stringify({ version: 1, document, pendingLyrics })
  }
}

export function parseSongRecoveryDraft(payload: string): SongRecoveryDraft | null {
  if (
    payload.length > DOCUMENT_RECOVERY_MAX_BYTES ||
    new Blob([payload]).size > DOCUMENT_RECOVERY_MAX_BYTES
  )
    return null
  try {
    const raw: unknown = JSON.parse(payload)
    if (!raw || typeof raw !== 'object') return null
    if ('version' in raw || 'document' in raw) {
      const { document, pendingLyrics } = current.parse(raw)
      const structure = remapPersistedStructureIds(document.structure, { songId: 'draft' })
      return { document: { ...document, songId: null, structure }, pendingLyrics }
    }
    const song = legacy.parse(raw)
    if (
      (song.lyrics?.split(/\r?\n/, maxControls + 1).length ?? 0) > maxControls ||
      (song.verseArrangement?.length ?? 0) > maxControls
    )
      return null
    const structure = buildPersistedStructureFromLyrics({
      songId: 'draft',
      lyrics: song.lyrics,
      verseArrangement: song.verseArrangement
    })
    if (!validStructure(structure)) return null
    return {
      document: {
        songId: null,
        title: song.title,
        artist: song.artist ?? null,
        composer: song.composer ?? null,
        tags: song.tags?.map((tag) => tag.name) ?? [],
        isFavorite: song.isFavorite ?? false,
        structure,
        projectedLyrics: song.lyrics ?? null,
        projectedVerseArrangement: song.verseArrangement ?? null
      },
      pendingLyrics: null
    }
  } catch {
    return null
  }
}
