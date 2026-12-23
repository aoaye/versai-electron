import { positionMap } from './positionMap'
import { newSongModelId } from './ids'
import {
  preserveOccurrencePerformance,
  exactSectionKeys,
  matchOccurrences
} from './preserveOccurrencePerformance'
import { buildPersistedStructureFromLyrics } from './buildFromLyrics'
import type { ChordAnchorConflict } from './editorTypes'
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

function matchLyricLines(
  previous: PersistedSongStructure,
  next: PersistedSongStructure
): Map<string, LyricLineRecord> {
  const mapped = new Map<string, LyricLineRecord>()
  const used = new Set<string>()
  const before = linesInOccurrenceOrder(previous)
  const after = linesInOccurrenceOrder(next)
  const keys = exactSectionKeys(previous, next)
  const kinds = new Map([...previous.definitions, ...next.definitions].map((d) => [d.id, d.type]))
  function group(
    lines: LyricLineRecord[],
    key: (line: LyricLineRecord) => string
  ): Map<string, LyricLineRecord[]> {
    const buckets = new Map<string, LyricLineRecord[]>()
    for (const line of lines) {
      const k = key(line)
      const rows = buckets.get(k) ?? []
      rows.push(line)
      buckets.set(k, rows)
    }
    return buckets
  }
  function pair(key: (line: LyricLineRecord) => string, unique = false): void {
    const old = group(before, key),
      fresh = group(after, key)
    for (const [k, lines] of old) {
      const candidates = fresh.get(k)
      if (!candidates || candidates.length !== lines.length) continue
      if (unique) {
        const unresolved = lines.filter((line) => !mapped.has(line.id))
        const available = candidates.filter((line) => !used.has(line.id))
        if (unresolved.length === 1 && available.length === 1) {
          mapped.set(unresolved[0].id, available[0])
          used.add(available[0].id)
        }
        continue
      }
      lines.forEach((line, i) => {
        const target = candidates[i]
        if (!mapped.has(line.id) && !used.has(target.id)) {
          mapped.set(line.id, target)
          used.add(target.id)
        }
      })
    }
  }
  pair((l) => JSON.stringify([keys.get(l.definitionId), l.ordinal]))
  pair((l) => JSON.stringify([kinds.get(l.definitionId), l.displayText]), true)
  pair((l) => JSON.stringify([kinds.get(l.definitionId), l.matchingText]), true)
  pair((l) => l.matchingText, true)
  return mapped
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

  // Match every line, including unchorded ones. Never guess which duplicate
  // kept its chords after an insertion or deletion.
  const mappedLines = current.chords.length
    ? matchLyricLines(current, scaffold)
    : new Map<string, LyricLineRecord>()
  const targets = new Map<string, Set<string>>()
  const origins = new Map<string, Set<string>>()
  if (current.chords.length && arrangement) {
    for (const [to, from] of matchOccurrences(current, scaffold, arrangement.id)) {
      const defs = targets.get(from.definitionId) ?? new Set<string>()
      targets.set(from.definitionId, defs.add(to.definitionId))
      const source = origins.get(to.definitionId) ?? new Set<string>()
      origins.set(to.definitionId, source.add(from.definitionId))
    }
  }
  const conflicts: ChordAnchorConflict[] = []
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
    const nextLine = mappedLines.get(oldLine.id)
    const definitions = targets.get(oldLine.definitionId)
    const destinations =
      definitions && definitions.size > 1
        ? Array.from(definitions, (id) =>
            scaffold.lines.find(
              (l) =>
                l.definitionId === id &&
                l.ordinal === oldLine.ordinal &&
                l.matchingText === oldLine.matchingText
            )
          )
        : [nextLine]
    const valid = destinations.filter(
      (line): line is LyricLineRecord => !!line && (origins.get(line.definitionId)?.size ?? 1) === 1
    )
    const relocated = valid
      .map((line) => remountChord(chord, oldLine, line))
      .filter((item): item is ChordEventRecord => !!item)
    if (relocated.length !== destinations.length) {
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
