import { positionMap } from './positionMap'
import { newSongModelId } from './ids'
import {
  exactSectionKeys,
  preserveOccurrencePerformance,
  matchOccurrences
} from './preserveOccurrencePerformance'
import { buildPersistedStructureFromLyrics } from './buildFromLyrics'
import type { SongEditConflict } from './editorTypes'
import type { ChordEventRecord, LyricLineRecord, PersistedSongStructure } from './types'

function remountChord(
  chord: ChordEventRecord,
  old: LyricLineRecord,
  line: LyricLineRecord
): ChordEventRecord | null {
  const anchor = chord.anchor
  const mounted = { ...chord, lineId: line.id }
  if (anchor.kind !== 'lyric_range' || old.displayText === line.displayText) return mounted
  const { startOffset: start, endOffset: end } = anchor
  const offsets = positionMap(old.displayText, line.displayText)
  const from = offsets[start]
  if (from === undefined || offsets[end] === undefined) return null
  const selected = old.displayText.slice(start, end)
  // End-exclusive ranges must not consume punctuation inserted just after
  // the anchored word. A point follows the character on its right.
  const to = from + selected.length
  if (line.displayText.slice(from, to) !== selected) return null
  if (
    start === end &&
    start < old.displayText.length &&
    line.displayText[from] !== old.displayText[start]
  )
    return null
  return { ...mounted, anchor: { kind: 'lyric_range', startOffset: from, endOffset: to } }
}

// A text match in another section never overrides the occurrence mapping.
// Repeated words inside a changed section require a unique destination.
function chordDestinations(
  current: PersistedSongStructure,
  next: PersistedSongStructure,
  arrangementId: string
): (line: LyricLineRecord) => LyricLineRecord[] {
  const targets = new Map<string, Set<string>>()
  const origins = new Map<string, Set<string>>()
  for (const [to, from] of matchOccurrences(current, next, arrangementId)) {
    const defs = targets.get(from.definitionId) ?? new Set<string>()
    targets.set(from.definitionId, defs.add(to.definitionId))
    const source = origins.get(to.definitionId) ?? new Set<string>()
    origins.set(to.definitionId, source.add(from.definitionId))
  }
  const hashes = new Map(
    [...current.definitions, ...next.definitions].map((d) => [d.id, d.contentHash])
  )
  const keys = exactSectionKeys(current, next)
  const positions = new Map(
    [...current.definitions, ...next.definitions].map((d) => [d.id, d.ordinal])
  )
  const oldGroups = new Map<string, LyricLineRecord[]>()
  const newGroups = new Map<string, LyricLineRecord[]>()
  function index(lines: LyricLineRecord[], groups: Map<string, LyricLineRecord[]>): void {
    for (const line of lines) {
      const rows = groups.get(line.matchingText) ?? []
      rows.push(line)
      groups.set(line.matchingText, rows)
    }
  }
  index(current.lines, oldGroups)
  index(next.lines, newGroups)
  return (line) => {
    const defs = targets.get(line.definitionId)
    if (!defs) return []
    const before = oldGroups.get(line.matchingText) ?? []
    const after = newGroups.get(line.matchingText) ?? []
    const result: LyricLineRecord[] = []
    for (const id of defs) {
      if (origins.get(id)?.size !== 1) return []
      const candidates = after.filter((l) => l.definitionId === id)
      const unchanged = hashes.get(line.definitionId) === hashes.get(id)
      if (unchanged) {
        // A moved, rewritten section with duplicate words cannot safely
        // inherit an anchor solely from a normalized content match.
        if (
          defs.size === 1 &&
          before.length > 1 &&
          positions.get(line.definitionId) !== positions.get(id) &&
          keys.get(line.definitionId) !== keys.get(id)
        )
          return []
        // Manual page breaks insert blank records without changing the
        // performed lyrics. Count matching words, not absolute row offsets.
        const originals = before
          .filter((l) => l.definitionId === line.definitionId)
          .sort((a, b) => a.ordinal - b.ordinal)
        if (originals.length !== candidates.length) return []
        const exact = candidates.sort((a, b) => a.ordinal - b.ordinal)[originals.indexOf(line)]
        if (!exact) return []
        result.push(exact)
      } else {
        if (
          candidates.length !== 1 ||
          before.filter((l) => l.definitionId === line.definitionId).length !== 1
        )
          return []
        // An edited section with a repeated line and no stable identity might
        // have traded places with another edited section.
        if (defs.size === 1 && (before.length !== 1 || after.length !== 1)) return []
        result.push(candidates[0])
      }
    }
    return result
  }
}

/**
 * Rebuild structure from a pasted lyric sheet and remount chords onto matching lines.
 * Preserves version/arrangement IDs and version.meta. Does not invent chords.
 */
export function applyBulkLyricsToStructure(
  current: PersistedSongStructure,
  lyrics: string,
  resolveConflicts: 'remove' | 'block' = 'block'
): { structure: PersistedSongStructure; conflicts: SongEditConflict[] } {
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

  const destinations =
    current.chords.length && arrangement
      ? chordDestinations(current, scaffold, arrangement.id)
      : () => []
  const conflicts: SongEditConflict[] = []
  if (arrangement && current.occurrences.some((o) => o.performance)) {
    const before = current.occurrences.filter(
      (o) => o.arrangementId === arrangement.id && o.performance
    )
    const retained = scaffold.occurrences.filter((o) => o.performance)
    if (retained.length < before.length)
      conflicts.push({
        kind: 'performance_conflict',
        reason: 'This edit removes a section with performance cues or musical settings'
      })
  }
  const remounted: ChordEventRecord[] = []
  const oldLinesById = new Map(current.lines.map((line) => [line.id, line]))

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
    const valid = destinations(oldLine)
    const relocated = valid
      .map((line) => remountChord(chord, oldLine, line))
      .filter((item): item is ChordEventRecord => !!item)
    if (!valid.length || relocated.length !== valid.length) {
      conflicts.push({
        kind: 'chord_anchor_conflict',
        chordId: chord.id,
        reason: `No unambiguous lyric line remains for chord after bulk apply ("${oldLine.displayText}")`
      })
      continue
    }
    relocated.forEach((item, index) =>
      remounted.push(index ? { ...item, id: newSongModelId() } : item)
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
