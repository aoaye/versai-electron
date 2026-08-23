import {
  addRange,
  applyPointerGesture,
  boundingRange,
  expandWholeChapter,
  filterVerses,
  formatReference,
  isChapterOnlyReference,
  isVerseSelected,
  normalizeSegments,
  parseReference,
  resolveBookFromCatalog,
  replaceWithRange,
  segmentsFromLegacyRange,
  scriptureSelectionFromLegacyRef,
  migrateScriptureProjectItem,
  scriptureSelectionsMatch,
  selectionCursorsFromSegments,
  toggleVerse,
  typedReferenceIntent,
  type BookResolver
} from '../../../src/shared/scriptureReference'
import type { VerseSegment } from '../../../src/shared/types'

const kings = { bookNumber: 11, bookName: '1 Kings' }
const john = { bookNumber: 43, bookName: 'John' }
const psalm = { bookNumber: 19, bookName: 'Psalm' }
const firstJohn = { bookNumber: 62, bookName: '1 John' }

const books = [kings, john, psalm, firstJohn]

const resolveBook: BookResolver = (part) => {
  const needle = part.trim().toLowerCase()
  return books.find((book) => book.bookName.toLowerCase() === needle) ?? null
}

function kingsSeg(start: number, end = start): VerseSegment {
  return { ...kings, chapter: 11, start, end }
}

describe('scriptureReference', () => {
  it('normalises out-of-order overlapping segments and merges adjacent runs', () => {
    expect(
      normalizeSegments([
        kingsSeg(12, 18),
        kingsSeg(7),
        kingsSeg(2, 4),
        kingsSeg(28),
        kingsSeg(32),
        kingsSeg(5, 6)
      ])
    ).toEqual([kingsSeg(2, 7), kingsSeg(12, 18), kingsSeg(28), kingsSeg(32)])
  })

  it('round-trips the acceptance-criteria references', () => {
    const cases = [
      '1 Kings 11:2-4,7,12-18,28,32',
      '1 Kings 11:2-4; 12:1-3',
      'John 3:16',
      'Psalm 23',
      '1 John 2:1-3; 3:2'
    ]
    for (const s of cases) {
      const parsed = parseReference(s, resolveBook)
      expect(parsed).not.toBeNull()
      expect(formatReference(parsed!)).toBe(s)
    }
    const unordered = parseReference('1 Kings 11:32,7,12-18,2-4,28', resolveBook)
    expect(formatReference(unordered!)).toBe('1 Kings 11:2-4,7,12-18,28,32')
  })

  it('returns null for malformed input and never yields end < start', () => {
    expect(parseReference('', resolveBook)).toBeNull()
    expect(parseReference('NotABook 1:1', resolveBook)).toBeNull()
    expect(parseReference('John 3:5-1', resolveBook)).toBeNull()
    expect(parseReference('John 3:abc', resolveBook)).toBeNull()
    expect(parseReference('John 3:', resolveBook)).toBeNull()
  })

  it('splits a whole-chapter selection when toggling a verse out', () => {
    const split = toggleVerse(
      [{ ...psalm, chapter: 23 }],
      psalm.bookNumber,
      psalm.bookName,
      23,
      4,
      6
    )
    expect(formatReference(split)).toBe('Psalm 23:1-3,5-6')
  })

  it('places shift-click cursors on a typed selection including whole chapters', () => {
    const range = parseReference('John 3:16', resolveBook)!
    expect(selectionCursorsFromSegments(range)).toEqual({
      anchor: { bookNumber: 43, chapter: 3, verse: 16 },
      focus: { bookNumber: 43, chapter: 3, verse: 16 }
    })
    expect(selectionCursorsFromSegments([{ ...psalm, chapter: 23 }], 6)).toEqual({
      anchor: { bookNumber: 19, chapter: 23, verse: 1 },
      focus: { bookNumber: 19, chapter: 23, verse: 6 }
    })
  })

  it('splits a range when ctrl-toggling a verse inside it', () => {
    const split = toggleVerse([kingsSeg(12, 18)], kings.bookNumber, kings.bookName, 11, 15)
    expect(formatReference(split)).toBe('1 Kings 11:12-14,16-18')
    expect(isVerseSelected(split, kings.bookNumber, 11, 15)).toBe(false)
    expect(isVerseSelected(split, kings.bookNumber, 11, 14)).toBe(true)
  })

  it('applies explorer pointer grammar including Ctrl+Shift add-range', () => {
    const click = applyPointerGesture([], null, kings.bookNumber, kings.bookName, 11, 2, {
      shift: false,
      ctrl: false
    })
    expect(formatReference(click.segments)).toBe('1 Kings 11:2')

    const shift = applyPointerGesture(
      click.segments,
      click.anchor,
      kings.bookNumber,
      kings.bookName,
      11,
      4,
      { shift: true, ctrl: false }
    )
    expect(formatReference(shift.segments)).toBe('1 Kings 11:2-4')

    const add = applyPointerGesture(
      shift.segments,
      { bookNumber: kings.bookNumber, chapter: 11, verse: 4 },
      kings.bookNumber,
      kings.bookName,
      11,
      18,
      { shift: true, ctrl: true }
    )
    const from12 = applyPointerGesture(
      shift.segments,
      { bookNumber: kings.bookNumber, chapter: 11, verse: 12 },
      kings.bookNumber,
      kings.bookName,
      11,
      18,
      { shift: true, ctrl: true }
    )
    expect(formatReference(from12.segments)).toBe('1 Kings 11:2-4,12-18')
    expect(
      formatReference(addRange(shift.segments, kings.bookNumber, kings.bookName, 11, 7, 7))
    ).toBe('1 Kings 11:2-4,7')
    void add
  })

  it('legacy range conversion and bounding range keep a single-chapter envelope', () => {
    expect(segmentsFromLegacyRange(43, 'John', 3, 16, 17)).toEqual([
      { ...john, chapter: 3, start: 16, end: 17 }
    ])
    expect(
      scriptureSelectionFromLegacyRef({
        bookNumber: 43,
        bookName: 'John',
        chapter: 3,
        verseStart: 16,
        verseEnd: 17,
        translationId: 'KJV'
      }).segments
    ).toEqual([{ ...john, chapter: 3, start: 16, end: 17 }])
    const bound = boundingRange(parseReference('1 Kings 11:2-4,7,12-18,28,32', resolveBook)!)
    expect(bound).toEqual({
      bookNumber: 11,
      bookName: '1 Kings',
      chapter: 11,
      verseStart: 2,
      verseEnd: 32
    })
  })

  it('filters verse lists by discontinuous selection', () => {
    const verses = [12, 13, 14, 15, 16, 17, 18].map((verse) => ({
      bookNumber: 11,
      chapter: 11,
      verse
    }))
    const segments = parseReference('1 Kings 11:12-14,16-18', resolveBook)!
    expect(filterVerses(verses, segments).map((v) => v.verse)).toEqual([12, 13, 14, 16, 17, 18])
  })

  it('replaceWithRange is a single contiguous selection', () => {
    expect(formatReference(replaceWithRange(43, 'John', 3, 16, 16))).toBe('John 3:16')
  })

  it('shift-click extends backward instead of resetting (replaces three-state cycle)', () => {
    const first = applyPointerGesture([], null, kings.bookNumber, kings.bookName, 11, 4, {
      shift: false,
      ctrl: false
    })
    const backward = applyPointerGesture(
      first.segments,
      first.anchor,
      kings.bookNumber,
      kings.bookName,
      11,
      2,
      { shift: true, ctrl: false }
    )
    expect(formatReference(backward.segments)).toBe('1 Kings 11:2-4')
  })

  it('resolves Psalm against a Psalms catalog entry', () => {
    const catalog = [{ bookNumber: 19, bookName: 'Psalms' }]
    expect(resolveBookFromCatalog('Psalm', catalog)).toEqual({
      bookNumber: 19,
      bookName: 'Psalms'
    })
  })

  it('expands a whole-chapter segment so ctrl-toggle splits instead of clearing', () => {
    const whole = parseReference('Psalm 23', resolveBook)!
    const expanded = expandWholeChapter(whole, psalm.bookNumber, psalm.bookName, 23, 6)
    const split = toggleVerse(expanded, psalm.bookNumber, psalm.bookName, 23, 3)
    expect(formatReference(split)).toBe('Psalm 23:1-2,4-6')
  })

  it('migrates legacy agenda scripture items on load', () => {
    const migrated = migrateScriptureProjectItem({
      id: 'scripture-1',
      title: 'John 3:16',
      type: 'scripture',
      scriptureRef: {
        bookNumber: 43,
        bookName: 'John',
        chapter: 3,
        verseStart: 16,
        verseEnd: 16,
        translationId: 'KJV'
      }
    } as never)
    expect(migrated.scriptureSelection).toEqual({
      translationId: 'KJV',
      segments: [{ ...john, chapter: 3, start: 16, end: 16 }]
    })
  })

  it('matches scripture selections by translation and formatted reference', () => {
    const left = {
      translationId: 'KJV',
      segments: [{ ...john, chapter: 3, start: 16, end: 17 }]
    }
    const right = {
      translationId: 'KJV',
      segments: [{ ...john, chapter: 3, start: 16, end: 17 }]
    }
    expect(scriptureSelectionsMatch(left, right)).toBe(true)
    expect(scriptureSelectionsMatch(left, { ...right, translationId: 'ESV' })).toBe(false)
  })

  it('treats chapter-only typing as navigate-only, not a whole-chapter selection', () => {
    expect(isChapterOnlyReference('John 3')).toBe(true)
    expect(isChapterOnlyReference('Psalm 23')).toBe(true)
    expect(isChapterOnlyReference('John 3:16')).toBe(false)
    expect(isChapterOnlyReference('1 John 2:1-3; 3:2')).toBe(false)
  })

  it('classifies typed input as book navigation, chapter navigation, or selection', () => {
    expect(typedReferenceIntent('John', resolveBook)).toEqual({
      type: 'navigate-book',
      book: john
    })
    expect(typedReferenceIntent('John 3', resolveBook)).toEqual({
      type: 'navigate-chapter',
      book: john,
      chapter: 3
    })
    expect(typedReferenceIntent('John 3:16', resolveBook)).toEqual({
      type: 'select',
      segments: [{ ...john, chapter: 3, start: 16, end: 16 }]
    })
    expect(typedReferenceIntent('NotABook', resolveBook).type).toBe('none')
  })

  it('shift-click keeps segments from other chapters', () => {
    const selected = parseReference('1 John 2:1-3; 3:2', resolveBook)!
    const shifted = applyPointerGesture(
      selected,
      { bookNumber: firstJohn.bookNumber, chapter: 2, verse: 1 },
      firstJohn.bookNumber,
      firstJohn.bookName,
      2,
      4,
      { shift: true, ctrl: false }
    )
    expect(formatReference(shifted.segments)).toBe('1 John 2:1-4; 3:2')
  })

  it('shift-click across chapters uses the ordered verse pool, not a mounted row', () => {
    const pool = [
      { chapter: 11, verse: 28 },
      { chapter: 11, verse: 29 },
      { chapter: 11, verse: 30 },
      { chapter: 12, verse: 1 },
      { chapter: 12, verse: 2 },
      { chapter: 12, verse: 3 }
    ]
    const click = applyPointerGesture([], null, kings.bookNumber, kings.bookName, 11, 28, {
      shift: false,
      ctrl: false
    })
    const shifted = applyPointerGesture(
      click.segments,
      click.anchor,
      kings.bookNumber,
      kings.bookName,
      12,
      3,
      { shift: true, ctrl: false },
      pool
    )
    expect(formatReference(shifted.segments)).toBe('1 Kings 11:28-30; 12:1-3')
    expect(shifted.anchor).toEqual(click.anchor)
  })
})
