import {
  columnStride,
  nextVerseFromArrow,
  splitIntoViewerColumns
} from '../../../src/renderer/src/utils/scriptureViewerLayout'

function visitByDown(verseCount: number, layout: 1 | 2): number[] {
  const visited = [1]
  let verse = 1
  for (let i = 0; i < verseCount - 1; i++) {
    const next = nextVerseFromArrow({ origin: verse, verseCount, key: 'ArrowDown', layout })
    if (next == null) break
    visited.push(next)
    verse = next
  }
  return visited
}

describe('scriptureViewerLayout', () => {
  it('keeps a single verse in one column even when the setting is two', () => {
    expect(splitIntoViewerColumns(['only'], 2)).toEqual([['only']])
  })

  it('splits at the midpoint for two columns', () => {
    expect(splitIntoViewerColumns([1, 2, 3, 4, 5], 2)).toEqual([
      [1, 2, 3],
      [4, 5]
    ])
  })

  it('visits every verse once with ArrowDown at both column counts', () => {
    const expected = [1, 2, 3, 4, 5]
    expect(visitByDown(5, 1)).toEqual(expected)
    expect(visitByDown(5, 2)).toEqual(expected)
  })

  it('treats ArrowRight as a no-op in single-column mode', () => {
    expect(
      nextVerseFromArrow({ origin: 2, verseCount: 5, key: 'ArrowRight', layout: 1 })
    ).toBeNull()
    expect(nextVerseFromArrow({ origin: 2, verseCount: 5, key: 'ArrowLeft', layout: 1 })).toBeNull()
  })

  it('moves one column across at the same row in two-column mode', () => {
    expect(columnStride(5, 2)).toBe(3)
    expect(nextVerseFromArrow({ origin: 1, verseCount: 5, key: 'ArrowRight', layout: 2 })).toBe(4)
    expect(nextVerseFromArrow({ origin: 2, verseCount: 5, key: 'ArrowRight', layout: 2 })).toBe(5)
    expect(nextVerseFromArrow({ origin: 4, verseCount: 5, key: 'ArrowLeft', layout: 2 })).toBe(1)
    expect(
      nextVerseFromArrow({ origin: 3, verseCount: 5, key: 'ArrowRight', layout: 2 })
    ).toBeNull()
  })

  it('keeps picker sequence arrows independent of chip density', () => {
    expect(
      nextVerseFromArrow({ origin: 16, verseCount: 36, key: 'ArrowRight', layout: 'sequence' })
    ).toBe(17)
    expect(
      nextVerseFromArrow({ origin: 16, verseCount: 36, key: 'ArrowDown', layout: 'sequence' })
    ).toBe(17)
  })
})
