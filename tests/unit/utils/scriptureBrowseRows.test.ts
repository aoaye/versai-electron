import {
  buildScriptureBrowseRows,
  browseRowIndexForChapter,
  browseRowIndexForVerse,
  browseSequenceOriginIndex,
  chapterAtBrowseRow,
  scriptureBrowseRowHeight,
  scriptureBrowseVerseHeight,
  SCRIPTURE_BROWSE_HEADER_HEIGHT
} from '../../../src/renderer/src/utils/scriptureBrowseRows'
import type { ScriptureVerseInfo } from '../../../src/shared/types'

function verse(chapter: number, n: number): ScriptureVerseInfo {
  return {
    id: `KJV-11-${chapter}-${n}`,
    translationId: 'KJV',
    bookNumber: 11,
    bookName: '1 Kings',
    bookAbbreviation: '1Ki',
    chapter,
    verse: n,
    text: `verse ${chapter}:${n}`
  }
}

describe('scriptureBrowseRows', () => {
  const verses = [verse(11, 28), verse(11, 29), verse(12, 1), verse(12, 2), verse(12, 3)]

  it('inserts a header before each chapter', () => {
    const rows = buildScriptureBrowseRows(verses)
    expect(
      rows.map((row) =>
        row.type === 'header' ? `h${row.chapter}` : `${row.verse.chapter}:${row.verse.verse}`
      )
    ).toEqual(['h11', '11:28', '11:29', 'h12', '12:1', '12:2', '12:3'])
  })

  it('finds header and verse indexes', () => {
    const rows = buildScriptureBrowseRows(verses)
    expect(browseRowIndexForChapter(rows, 12)).toBe(3)
    expect(browseRowIndexForVerse(rows, 12, 3)).toBe(6)
    expect(chapterAtBrowseRow(rows, 4)).toBe(12)
    expect(scriptureBrowseRowHeight(rows[0])).toBe(SCRIPTURE_BROWSE_HEADER_HEIGHT)
    expect(scriptureBrowseRowHeight(rows[1])).toBe(scriptureBrowseVerseHeight(verses[0].text))
  })

  it('sizes verse rows from text length so long passages get more height', () => {
    expect(scriptureBrowseVerseHeight('short')).toBeLessThan(
      scriptureBrowseVerseHeight('a'.repeat(200))
    )
    expect(scriptureBrowseVerseHeight('a'.repeat(80), 400)).toBeLessThan(
      scriptureBrowseVerseHeight('a'.repeat(80), 120)
    )
  })

  it('starts arrow movement from the active chapter when there is no focus', () => {
    const sequence = [
      { chapter: 1, verse: 1 },
      { chapter: 23, verse: 1 },
      { chapter: 23, verse: 2 }
    ]
    expect(browseSequenceOriginIndex(sequence, null, 23, true)).toBe(0)
    expect(sequence[browseSequenceOriginIndex(sequence, null, 23, true) + 1]).toEqual({
      chapter: 23,
      verse: 1
    })
    expect(browseSequenceOriginIndex(sequence, { chapter: 23, verse: 1 }, 23, true)).toBe(1)
  })
})
