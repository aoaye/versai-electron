import { matchOccurrences } from './preserveOccurrencePerformance'
import { reflowReviewedLyrics } from './reflowReviewedLyrics'
import { applyBulkLyricsToStructure } from './applyBulkLyrics'
import { buildSourceDocumentFromStructure } from './buildSourceDocumentFromEditor'
import type { PersistedSongStructure } from './types'

export type CaptionCue = {
  startMs: number
  endMs: number
  lines: string[]
  words?: import('./lyricReview').TimedWord[]
  pausesMs?: number[]
}
export type LyricSearchMatch = {
  id: number | string
  source?: string
  url?: string
  title: string
  artist: string
  album: string
  text: string
}
export type LyricSearchResult = { matches: LyricSearchMatch[]; warnings: string[] }
export type RecordingLyrics = {
  source: string
  cues: CaptionCue[]
  playbackPath?: string
  mediaUrl?: string
  youtubeId?: string
}

function clockMs(time: string): number {
  return Math.round(
    time
      .replace(',', '.')
      .split(':')
      .reduce((seconds, value) => seconds * 60 + Number(value), 0) * 1000
  )
}

/** A roll-up caption can repeat the preceding cue while both are visible. */
export function parseCaptionCues(text: string): CaptionCue[] {
  const cues: CaptionCue[] = []
  const youtubeRollup = /^Kind: captions\s*$/m.test(text) && /align:start position:0%/.test(text)
  let previous: CaptionCue | undefined
  for (const block of text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split(youtubeRollup ? /\n\n+/ : /\n[ \t]*\n/)) {
    const rows = block.trim().split('\n')
    if (/^(NOTE(?:\s|$)|STYLE$|REGION$)/.test(rows[0] ?? '')) continue
    const timing = rows.findIndex((row) => row.includes('-->'))
    if (timing < 0 || timing > 1) continue
    const match = rows[timing]
      .trim()
      .match(
        /^((?:\d{2,}:)?\d{2}:\d{2}[.,]\d{3})\s+-->\s+((?:\d{2,}:)?\d{2}:\d{2}[.,]\d{3})(?:\s|$)/
      )
    if (!match) continue
    const startMs = clockMs(match[1]),
      endMs = clockMs(match[2])
    if (endMs <= startMs) continue
    const lines = rows
      .slice(timing + 1)
      .map((row) =>
        row
          .replace(/<[^>]+>/g, '')
          .replace(
            /&(amp|lt|gt|nbsp|quot|apos);/g,
            (_, key: string) =>
              ({ amp: '&', lt: '<', gt: '>', nbsp: ' ', quot: '"', apos: "'" })[key] ?? ''
          )
          .trim()
      )
      .filter(Boolean)
    let overlap = 0
    if (previous && (startMs < previous.endMs || (youtubeRollup && startMs === previous.endMs))) {
      for (let n = Math.min(previous.lines.length, lines.length); n > 0; n--) {
        if (previous.lines.slice(-n).every((line, i) => line === lines[i])) {
          overlap = n
          break
        }
      }
    }
    previous = { startMs, endMs, lines }
    if (overlap < lines.length) cues.push({ startMs, endMs, lines: lines.slice(overlap) })
  }
  return cues
}

function sectionHeader(row: string): string | undefined {
  const key = row
    .trim()
    .replace(/:$/, '')
    .replace(/^\[(.*)\]$/, '$1')
    .trim()
  const name = /^(verse|chorus|hook|bridge|tag|outro)(?:\s+\d+)?$/i.exec(key)?.[1].toLowerCase()
  return name === 'hook' ? 'chorus' : name
}

export function previewLyricPages(...args: Parameters<typeof prepareLyricDraft>): string[][] {
  return prepareLyricDraft(...args).pages
}

export function prepareLyricDraft(
  text: string,
  marker: string,
  keepPages: boolean,
  preferredLines = 3,
  recognizeSections = false,
  existingLines?: ReadonlySet<string>
): { pages: string[][]; lyrics: string } {
  const lyrics: string[] = []
  if (!Number.isSafeInteger(preferredLines) || preferredLines < 1)
    throw new RangeError('Enter a positive whole number of lines.')
  const pages: string[][] = []
  let block: string[] = []
  function flush(): void {
    let index = 0
    while (index < block.length) {
      const remaining = block.length - index
      const count = keepPages ? remaining : preferredLines
      pages.push(block.slice(index, index + count))
      index += count
    }
    block = []
  }
  for (const row of text.replace(/\r\n?/g, '\n').split('\n')) {
    const section = recognizeSections && !existingLines?.has(row.trim()) && sectionHeader(row)
    if (!row.trim() || (marker.trim() && row.trim() === marker.trim())) {
      flush()
      // Keep manual page breaks editable on subsequent bulk applies.
      if (existingLines && !row.trim() && lyrics.at(-1)) lyrics.push('')
    } else if (section) {
      flush()
      lyrics.push('[' + section + ']')
    } else {
      block.push(row)
      lyrics.push(row)
    }
  }
  flush()
  return { pages, lyrics: lyrics.join('\n') }
}

export function editorLyricPageText(structure: PersistedSongStructure): string {
  const atoms = buildSourceDocumentFromStructure(structure).atoms
  const ids = structure.projectionSlideGroups?.flatMap((group) => group.sourceSpanIds)
  if (ids?.length === atoms.length && ids.every((id, i) => id === atoms[i].id)) {
    let index = 0
    return (structure.projectionSlideGroups ?? [])
      .map((group) =>
        group.sourceSpanIds.map(() => atoms[index++].text.replace(/\n$/, '')).join('\n')
      )
      .join('\n\n')
  }
  // The source marks every intra-section line with a trailing newline.
  return atoms
    .map((atom) => (atom.text.endsWith('\n') ? atom.text : atom.text + '\n\n'))
    .join('')
    .trimEnd()
}

export function structureWithReviewedPages(
  current: PersistedSongStructure,
  pages: string[][],
  allowEdits = false,
  source?: { text: string; marker: string }
): PersistedSongStructure {
  const words = pages.flat()
  if (!words.length) throw new Error('Add lyrics before applying.')
  let structure = current
  let atoms = buildSourceDocumentFromStructure(structure).atoms
  const matches = (): boolean => {
    const visible = atoms.filter((atom) => atom.text.trim())
    return (
      visible.length === words.length &&
      visible.every((atom, i) => atom.text.replace(/\n$/, '') === words[i])
    )
  }
  if (!matches()) {
    if (atoms.some((atom) => atom.text.trim())) {
      if (!allowEdits)
        throw new Error('Use a new song to import different words or review the edits first.')
      structure = reflowReviewedLyrics(current, words)
    } else {
      const lyrics = source
        ? prepareLyricDraft(source.text, source.marker, true, 1, true).lyrics
        : words.join('\n')
      structure = applyBulkLyricsToStructure(current, lyrics).structure
    }
    atoms = buildSourceDocumentFromStructure(structure).atoms
    if (!matches())
      throw new Error(
        'The editor could not preserve every line. Review section markers and leading or trailing spaces.'
      )
  }
  return attachLyricPages(structure, pages)
}

export function attachLyricPages(
  structure: PersistedSongStructure,
  pages: string[][],
  previous?: PersistedSongStructure
): PersistedSongStructure {
  const atoms = buildSourceDocumentFromStructure(structure).atoms
  if (!pages.length) return { ...structure, projectionSlideGroups: null }
  const lines = pages.flat()
  const visible = atoms.filter((atom) => atom.text.trim())
  if (
    visible.length !== lines.length ||
    visible.some((atom, i) => atom.text.trim() !== lines[i].trim())
  ) {
    throw Error(
      'Could not preserve every line. Check bracketed labels and use [verse], [chorus], [bridge], [tag] or [outro].'
    )
  }
  // A wording-only edit must retain reviewed slide breaks, including breaks
  // which are not represented in projectedLyrics. Structural edits repaginate.
  if (previous?.projectionSlideGroups?.length) {
    const arrangement = previous.arrangements.find((a) => a.isDefault) ?? previous.arrangements[0]
    const matches = arrangement ? matchOccurrences(previous, structure, arrangement.id) : undefined
    const order = arrangement?.orderedOccurrenceIds
    // A rewritten section may have no text in common with its previous
    // wording. That disqualifies cue transfer, but does not move its pages.
    const types = new Map(
      [...previous.definitions, ...structure.definitions].map((d) => [d.id, d.type])
    )
    const originalById = new Map(previous.occurrences.map((o) => [o.id, o]))
    const sameOrder =
      order &&
      matches &&
      structure.occurrences.length === order.length &&
      structure.occurrences.every((occ, i) => {
        const prior = originalById.get(order[i])
        if (!prior || types.get(prior.definitionId) !== types.get(occ.definitionId)) return false
        const matched = matches.get(occ)
        return !matched || matched.id === prior.id
      })
    const original = buildSourceDocumentFromStructure(previous).atoms
    const oldIds = previous.projectionSlideGroups.flatMap((group) => group.sourceSpanIds)
    if (
      sameOrder &&
      original.length === atoms.length &&
      oldIds.length === atoms.length &&
      original.every(
        (atom, i) =>
          oldIds[i] === atom.id &&
          atom.text.endsWith('\n') === atoms[i].text.endsWith('\n') &&
          !!atom.text.trim() === !!atoms[i].text.trim()
      )
    ) {
      let cursor = 0
      return {
        ...structure,
        projectionSlideGroups: previous.projectionSlideGroups.map((group) => ({
          sourceSpanIds: group.sourceSpanIds.map(() => atoms[cursor++].id)
        }))
      }
    }
  }
  let index = 0
  const groups = pages.map((page) => {
    const ids: string[] = []
    for (let line = 0; line < page.length; line++) {
      while (index < atoms.length && !atoms[index].text.trim()) ids.push(atoms[index++].id)
      ids.push(atoms[index++].id)
    }
    return { sourceSpanIds: ids }
  })
  groups[groups.length - 1].sourceSpanIds.push(...atoms.slice(index).map((atom) => atom.id))
  return { ...structure, projectionSlideGroups: groups }
}
