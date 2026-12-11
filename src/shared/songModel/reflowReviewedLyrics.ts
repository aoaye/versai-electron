import diff from 'fast-diff'
import { normalizeLyricMatchingText } from '../lyricTracking/normalizeLyricLine'
import { hashStringFnv1a } from '../textMeasurement/generatedPageHash'
import { newSongModelId } from './ids'
import type { PersistedSongStructure, LyricLineRecord, ChordEventRecord } from './types'

/** Relocate an existing offset using text on either side of the edit. */
function positionMap(original: string, updated: string): Int32Array {
  const map = new Int32Array(original.length + 1)
  let from = 0,
    to = 0
  for (const [operation, text] of diff(original, updated)) {
    if (operation === 1) {
      to += text.length
      map[from] = to
      continue
    }
    for (let i = 0; i < text.length; i++) {
      map[from++] = to
      if (operation === 0) to++
    }
    map[from] = to
  }
  return map
}
export function reflowReviewedLyrics(
  current: PersistedSongStructure,
  rows: string[]
): PersistedSongStructure {
  const result = structuredClone(current)
  const arrangement = result.arrangements.find((a) => a.isDefault) ?? result.arrangements[0]
  if (!arrangement) throw new Error('Missing song arrangement.')
  const occurrences = arrangement.orderedOccurrenceIds.map(
    (id) => result.occurrences.find((o) => o.id === id)!
  )
  const sections = occurrences.map((o) =>
    current.lines
      .filter((l) => l.definitionId === o.definitionId)
      .sort((a, b) => a.ordinal - b.ordinal)
  )
  const originals = sections.map((lines) => lines.map((l) => l.displayText).join('\n'))
  const old = originals.join('\n'),
    next = rows.join('\n')
  const offsets = positionMap(old, next)
  const starts: number[] = []
  let pos = 0
  for (const row of rows) {
    starts.push(pos)
    pos += row.length + 1
  }
  let originalStart = 0
  const bounds = originals.map((section) => {
    const n = originalStart
    originalStart += section.length + 1
    return offsets[n]
  })
  bounds[0] = 0
  const buckets: string[][] = sections.map(() => [])
  let section = 0
  for (const [i, row] of rows.entries()) {
    while (section + 1 < bounds.length && starts[i] >= bounds[section + 1]) section++
    if (
      section + 1 < bounds.length &&
      starts[i] < bounds[section + 1] &&
      starts[i] + row.length > bounds[section + 1]
    )
      throw new Error('Keep a line break between song sections.')
    buckets[section].push(row)
  }
  const replacements = new Map<string, string>()
  const retained = new Set<string>()
  const editedOccurrences = new Set<string>()
  for (const [i, occ] of occurrences.entries()) {
    const def = current.definitions.find((d) => d.id === occ.definitionId)!
    const oldLines = sections[i],
      content = buckets[i].join('\n')
    if (!content && current.chords.some((c) => oldLines.some((l) => l.id === c.lineId)))
      throw new Error('Move the chords before removing this entire section.')
    if (!content) {
      editedOccurrences.add(occ.id)
      continue
    }
    if (content === originals[i]) continue
    const key = JSON.stringify([def.id, content])
    let id = replacements.get(key)
    if (!id) {
      id = newSongModelId()
      replacements.set(key, id)
      const lines: LyricLineRecord[] = buckets[i].map((displayText, ordinal) => ({
        id: newSongModelId(),
        definitionId: id!,
        displayText,
        ordinal,
        matchingText: normalizeLyricMatchingText(displayText)
      }))
      const mapped = positionMap(originals[i], content)
      const lineEnds: number[] = []
      let start = 0
      for (const line of lines) {
        lineEnds.push(start + line.displayText.length)
        start += line.displayText.length + 1
      }
      let prior = 0
      for (const line of oldLines) {
        for (const chord of current.chords.filter((c) => c.lineId === line.id)) {
          const a = chord.anchor
          const offset =
            a.kind === 'lyric_range'
              ? a.startOffset
              : a.kind === 'line_boundary' && a.position === 'after'
                ? line.displayText.length
                : 0
          const from = mapped[prior + offset]
          const to = a.kind === 'lyric_range' ? mapped[prior + a.endOffset] : from
          const ix = lineEnds.findIndex((end) => end >= from)
          if (
            ix < 0 ||
            to > lineEnds[ix] ||
            (a.kind === 'lyric_range' && a.endOffset > a.startOffset && from === to)
          )
            throw new Error(
              'An edit removes or divides a chord anchor. Adjust the break or move the chord in the song editor.'
            )
          const lineStart = ix === 0 ? 0 : lineEnds[ix - 1] + 1
          const anchor: ChordEventRecord['anchor'] =
            a.kind === 'lyric_range'
              ? { kind: 'lyric_range', startOffset: from - lineStart, endOffset: to - lineStart }
              : a.kind === 'line_boundary' &&
                  from !== (a.position === 'before' ? lineStart : lineEnds[ix])
                ? {
                    kind: 'lyric_range',
                    startOffset: from - lineStart,
                    endOffset: from - lineStart
                  }
                : a
          result.chords.push({ ...chord, id: newSongModelId(), lineId: lines[ix].id, anchor })
        }
        prior += line.displayText.length + 1
      }
      result.lines.push(...lines)
      result.definitions.push({
        ...def,
        id,
        orderedLineIds: lines.map((l) => l.id),
        ordinal: result.definitions.length,
        contentHash: hashStringFnv1a(def.type + '\0' + normalizeLyricMatchingText(content))
      })
    }
    occ.definitionId = id
  }
  result.occurrences = result.occurrences.filter((o) => !editedOccurrences.has(o.id))
  arrangement.orderedOccurrenceIds = arrangement.orderedOccurrenceIds.filter(
    (id) => !editedOccurrences.has(id)
  )
  for (const o of result.occurrences) retained.add(o.definitionId)
  // Keep unused definitions authored outside the default arrangement.
  const touched = new Set(sections.flatMap((lines) => lines.map((l) => l.definitionId)))
  result.definitions = result.definitions.filter((d) => !touched.has(d.id) || retained.has(d.id))
  const defs = new Set(result.definitions.map((d) => d.id))
  result.lines = result.lines.filter((l) => defs.has(l.definitionId))
  const ids = new Set(result.lines.map((l) => l.id))
  result.chords = result.chords.filter((c) => ids.has(c.lineId))
  return result
}
