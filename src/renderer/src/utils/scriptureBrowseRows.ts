import type { ScriptureVerseInfo } from '../../../shared/types'

export const SCRIPTURE_BROWSE_HEADER_HEIGHT = 28
export const SCRIPTURE_BROWSE_VERSE_HEIGHT = 40
const VERSE_CHARS_PER_LINE = 36
const VERSE_LINE_HEIGHT = 18
const VERSE_ROW_PADDING = 12
const VERSE_ROW_MAX_HEIGHT = 240

export type ScriptureBrowseRow =
  | { type: 'header'; chapter: number }
  | { type: 'verse'; verse: ScriptureVerseInfo }

export function buildScriptureBrowseRows(verses: ScriptureVerseInfo[]): ScriptureBrowseRow[] {
  const rows: ScriptureBrowseRow[] = []
  let lastChapter: number | null = null
  for (const verse of verses) {
    if (verse.chapter !== lastChapter) {
      rows.push({ type: 'header', chapter: verse.chapter })
      lastChapter = verse.chapter
    }
    rows.push({ type: 'verse', verse })
  }
  return rows
}

export function chapterAtBrowseRow(
  rows: readonly ScriptureBrowseRow[],
  index: number
): number | null {
  const row = rows[index]
  if (!row) return null
  return row.type === 'header' ? row.chapter : row.verse.chapter
}

export function browseRowIndexForChapter(
  rows: readonly ScriptureBrowseRow[],
  chapter: number
): number {
  return rows.findIndex((row) => row.type === 'header' && row.chapter === chapter)
}

export function browseRowIndexForVerse(
  rows: readonly ScriptureBrowseRow[],
  chapter: number,
  verse: number
): number {
  return rows.findIndex(
    (row) => row.type === 'verse' && row.verse.chapter === chapter && row.verse.verse === verse
  )
}

export function scriptureBrowseVerseHeight(text: string, widthPx = 0): number {
  const charsPerLine = Math.max(
    24,
    widthPx > 0 ? Math.floor((widthPx - 40) / 7) : VERSE_CHARS_PER_LINE
  )
  const lines = Math.max(1, Math.ceil(text.length / charsPerLine))
  return Math.min(VERSE_ROW_MAX_HEIGHT, VERSE_ROW_PADDING + lines * VERSE_LINE_HEIGHT)
}

export function scriptureBrowseRowHeight(row: ScriptureBrowseRow | undefined, widthPx = 0): number {
  if (!row) return SCRIPTURE_BROWSE_VERSE_HEIGHT
  if (row.type === 'header') return SCRIPTURE_BROWSE_HEADER_HEIGHT
  return scriptureBrowseVerseHeight(row.verse.text, widthPx)
}

export function browseSequenceOriginIndex(
  sequence: ReadonlyArray<{ chapter: number; verse: number }>,
  focus: { chapter: number; verse: number } | null,
  activeChapter: number,
  forward: boolean
): number {
  if (focus) {
    const found = sequence.findIndex(
      (entry) => entry.chapter === focus.chapter && entry.verse === focus.verse
    )
    if (found >= 0) return found
  }
  const chapterIndexes = sequence.flatMap((entry, index) =>
    entry.chapter === activeChapter ? [index] : []
  )
  if (chapterIndexes.length === 0) return forward ? -1 : sequence.length
  return forward ? chapterIndexes[0] - 1 : chapterIndexes[chapterIndexes.length - 1] + 1
}
