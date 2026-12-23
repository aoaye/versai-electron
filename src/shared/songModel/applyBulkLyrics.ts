import { preserveOccurrencePerformance } from './preserveOccurrencePerformance'
import { buildPersistedStructureFromLyrics } from './buildFromLyrics'
import type { ChordAnchorConflict } from './editorTypes'
import type { ChordEventRecord, LyricLineRecord, PersistedSongStructure } from './types'

function clampLyricRangeAnchor(chord: ChordEventRecord, newTextLength: number): ChordEventRecord {
  if (chord.anchor.kind !== 'lyric_range') return chord
  const startOffset = Math.max(0, Math.min(chord.anchor.startOffset, newTextLength))
  const endOffset = Math.max(startOffset, Math.min(chord.anchor.endOffset, newTextLength))
  return {
    ...chord,
    anchor: { kind: 'lyric_range', startOffset, endOffset }
  }
}

function linesInOccurrenceOrder(structure: PersistedSongStructure): LyricLineRecord[] {
  const arrangement =
    structure.arrangements.find((a) => a.isDefault) ?? structure.arrangements[0] ?? null
  const ordered =
    arrangement?.orderedOccurrenceIds
      .map((id) => structure.occurrences.find((o) => o.id === id))
      .filter((o): o is NonNullable<typeof o> => Boolean(o)) ??
    [...structure.occurrences].sort((a, b) => a.position - b.position)

  const seenDefinitions = new Set<string>()
  const out: LyricLineRecord[] = []
  for (const occ of ordered) {
    if (seenDefinitions.has(occ.definitionId)) continue
    seenDefinitions.add(occ.definitionId)
    const lines = structure.lines
      .filter((l) => l.definitionId === occ.definitionId)
      .sort((a, b) => a.ordinal - b.ordinal)
    out.push(...lines)
  }
  return out
}

/**
 * Rebuild structure from a pasted lyric sheet and remount chords onto matching lines.
 * Preserves version/arrangement IDs and version.meta. Does not invent chords.
 */
export function applyBulkLyricsToStructure(
  current: PersistedSongStructure,
  lyrics: string,
  resolveConflicts: 'remove' | 'block' = 'block'
): { structure: PersistedSongStructure; conflicts: ChordAnchorConflict[] } {
  const arrangement =
    current.arrangements.find((a) => a.isDefault) ?? current.arrangements[0] ?? null

  const scaffold = buildPersistedStructureFromLyrics({
    songId: current.version.songId,
    lyrics,
    versionId: current.version.id,
    arrangementId: arrangement?.id,
    createdAt: current.version.createdAt,
    meta: current.version.meta,
    verseArrangement: null
  })

  const rebuiltArrangement = scaffold.arrangements[0]
  if (rebuiltArrangement && arrangement?.performance) {
    rebuiltArrangement.performance = { ...arrangement.performance }
  }
  preserveOccurrencePerformance(current, scaffold, arrangement?.id)

  const pool = new Map<string, LyricLineRecord[]>()
  for (const line of linesInOccurrenceOrder(scaffold)) {
    const key = line.matchingText
    const bucket = pool.get(key)
    if (bucket) bucket.push(line)
    else pool.set(key, [line])
  }

  const conflicts: ChordAnchorConflict[] = []
  const remounted: ChordEventRecord[] = []
  const oldLinesById = new Map(current.lines.map((line) => [line.id, line]))

  const mappedLines = new Map<string, LyricLineRecord>()
  for (const chord of current.chords) {
    const oldLine = oldLinesById.get(chord.lineId)
    if (!oldLine) {
      conflicts.push({
        kind: 'chord_anchor_conflict',
        chordId: chord.id,
        reason: 'Chord line is missing from the previous structure'
      })
      continue
    }
    const bucket = pool.get(oldLine.matchingText)
    const nextLine = mappedLines.get(oldLine.id) ?? bucket?.shift()
    if (!nextLine) {
      conflicts.push({
        kind: 'chord_anchor_conflict',
        chordId: chord.id,
        reason: `No matching lyric line remains for chord after bulk apply ("${oldLine.displayText}")`
      })
      continue
    }
    mappedLines.set(oldLine.id, nextLine)
    remounted.push(
      clampLyricRangeAnchor(
        {
          ...chord,
          lineId: nextLine.id
        },
        nextLine.displayText.length
      )
    )
  }

  if (conflicts.length > 0 && resolveConflicts === 'block') {
    return { structure: structuredClone(current), conflicts }
  }

  const structure: PersistedSongStructure = {
    ...scaffold,
    lyricReview: current.lyricReview,
    version: {
      ...scaffold.version,
      meta: { ...current.version.meta },
      projectedLyrics: scaffold.version.projectedLyrics,
      projectedVerseArrangement: scaffold.version.projectedVerseArrangement
    },
    chords: remounted,
    projectionSlideGroups: current.projectionSlideGroups ?? null
  }

  return { structure, conflicts: resolveConflicts === 'remove' ? [] : conflicts }
}
