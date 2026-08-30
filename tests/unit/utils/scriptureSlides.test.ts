import type { ScriptureVerseInfo } from '../../../src/shared/types'
import {
  buildScriptureSlides,
  continuousScriptureSlideId,
  perVerseScriptureSlideId
} from '../../../src/renderer/src/utils/scriptureSlides'

function verse(overrides: Partial<ScriptureVerseInfo> & { verse: number }): ScriptureVerseInfo {
  return {
    id: `v-${overrides.verse}`,
    translationId: 'KJV',
    bookNumber: 43,
    bookName: 'John',
    bookAbbreviation: 'Jhn',
    chapter: 3,
    text: `text ${overrides.verse}`,
    ...overrides
  }
}

describe('buildScriptureSlides', () => {
  const verses = [verse({ verse: 16 }), verse({ verse: 17 })]

  it('returns empty for empty verses', () => {
    expect(
      buildScriptureSlides([], {
        layout: 'per-verse',
        translationLabel: 'KJV',
        rangeStart: 1,
        rangeEnd: 1
      })
    ).toEqual([])
  })

  it('builds one slide per verse with structured scripture primary', () => {
    const slides = buildScriptureSlides(verses, {
      layout: 'per-verse',
      translationLabel: 'King James',
      rangeStart: 16,
      rangeEnd: 17
    })
    expect(slides).toHaveLength(2)
    expect(slides[0]).toEqual({
      id: 'scripture-KJV-43-3-16',
      text: 'John 3:16 (KJV)\n\ntext 16',
      contentKind: 'scripture',
      scripture: {
        arrangement: 'stacked',
        primary: {
          label: 'KJV',
          reference: 'John 3:16',
          text: 'text 16'
        }
      }
    })
    expect(slides[1].id).toBe('scripture-KJV-43-3-17')
    expect(slides[0].text).not.toContain('King James')
    expect(slides[0].scripture?.primary).toBeTruthy()
  })

  it('builds a single continuous slide using translationLabel in the body', () => {
    const slides = buildScriptureSlides(verses, {
      layout: 'continuous',
      translationLabel: 'King James',
      rangeStart: 16,
      rangeEnd: 17
    })
    expect(slides).toHaveLength(1)
    expect(slides[0].id).toBe('scripture-KJV-43-3-16-17-continuous')
    expect(slides[0].text).toBe('John 3:16-17 (King James)\n\n[16] text 16 [17] text 17')
    expect(slides[0].scripture?.primary).toEqual({
      label: 'King James',
      reference: 'John 3:16-17',
      text: '[16] text 16 [17] text 17'
    })
  })

  it('uses a single-verse range label when only one verse is passed', () => {
    const slides = buildScriptureSlides([verse({ verse: 16 })], {
      layout: 'continuous',
      translationLabel: 'KJV',
      rangeStart: 16,
      rangeEnd: 16
    })
    expect(slides[0].text.startsWith('John 3:16 (KJV)')).toBe(true)
    expect(slides[0].id).toBe('scripture-KJV-43-3-16-16-continuous')
  })

  it('omits gapped verses from per-verse slides', () => {
    const gapped = [12, 13, 14, 16, 17, 18].map((n) => verse({ verse: n }))
    const slides = buildScriptureSlides(gapped, {
      layout: 'per-verse',
      translationLabel: 'KJV',
      rangeStart: 12,
      rangeEnd: 18
    })
    expect(slides).toHaveLength(6)
    expect(slides.map((s) => s.id)).toEqual([
      'scripture-KJV-43-3-12',
      'scripture-KJV-43-3-13',
      'scripture-KJV-43-3-14',
      'scripture-KJV-43-3-16',
      'scripture-KJV-43-3-17',
      'scripture-KJV-43-3-18'
    ])
    const ref = {
      bookNumber: 43,
      bookName: 'John',
      chapter: 3,
      verseStart: 12,
      verseEnd: 18,
      translationId: 'KJV',
      segments: [
        { bookNumber: 43, bookName: 'John', chapter: 3, start: 12, end: 14 },
        { bookNumber: 43, bookName: 'John', chapter: 3, start: 16, end: 18 }
      ]
    }
    expect(
      ref.segments.flatMap((s) => {
        const ids: string[] = []
        for (let n = s.start; n <= s.end; n++) ids.push(`scripture-KJV-43-3-${n}`)
        return ids
      })
    ).toEqual(slides.map((s) => s.id))
  })

  it('gives gapped continuous selections a distinct slide id from a contiguous envelope', () => {
    const gapped = [12, 13, 14, 16, 17, 18].map((n) => verse({ verse: n }))
    const contiguous = [12, 13, 14, 15, 16, 17, 18].map((n) => verse({ verse: n }))
    const gappedSlide = buildScriptureSlides(gapped, {
      layout: 'continuous',
      translationLabel: 'KJV',
      rangeStart: 12,
      rangeEnd: 18
    })[0]
    const contiguousSlide = buildScriptureSlides(contiguous, {
      layout: 'continuous',
      translationLabel: 'KJV',
      rangeStart: 12,
      rangeEnd: 18
    })[0]
    expect(contiguousSlide.id).toBe('scripture-KJV-43-3-12-18-continuous')
    expect(gappedSlide.id).toBe('scripture-KJV-43-3-12-14_16-18-continuous')
    expect(gappedSlide.id).not.toBe(contiguousSlide.id)
  })

  describe('dual-translation scripture slides', () => {
    const dualVerses = [verse({ verse: 16 }), verse({ verse: 17 })]
    const secondary = dualVerses.map((v) =>
      verse({ verse: v.verse, translationId: 'NIV', text: `${v.text} (NIV)` })
    )

    it('embeds structured primary and secondary blocks without changing legacy text', () => {
      const slides = buildScriptureSlides(dualVerses, {
        layout: 'per-verse',
        translationLabel: 'KJV',
        rangeStart: 16,
        rangeEnd: 17,
        secondaryVerses: secondary,
        secondaryTranslationLabel: 'NIV',
        arrangement: 'side-by-side'
      })
      expect(slides[0].text).toBe('John 3:16 (KJV)\n\ntext 16')
      expect(slides[0].scripture?.arrangement).toBe('side-by-side')
      expect(slides[0].scripture?.secondary?.label).toBe('NIV')
      expect(slides).toHaveLength(2)
    })

    it('omits secondary block when alignment status is omitted', () => {
      const slides = buildScriptureSlides([verse({ verse: 16 })], {
        layout: 'per-verse',
        translationLabel: 'KJV',
        rangeStart: 16,
        rangeEnd: 16,
        arrangement: 'side-by-side',
        alignedSecondaries: [{ status: 'omitted' }]
      })
      expect(slides[0].scripture?.secondary).toBeUndefined()
      expect(slides[0].scripture?.secondaryStatus).toBe('omitted')
    })

    it('renders merged secondary with span citation', () => {
      const slides = buildScriptureSlides([verse({ verse: 16 })], {
        layout: 'per-verse',
        translationLabel: 'KJV',
        rangeStart: 16,
        rangeEnd: 16,
        arrangement: 'stacked',
        alignedSecondaries: [
          {
            status: 'merged',
            block: {
              label: 'NIV',
              reference: 'John 3:16-17',
              text: 'merged body'
            }
          }
        ]
      })
      expect(slides[0].scripture?.secondary?.reference).toBe('John 3:16-17')
      expect(slides[0].scripture?.secondary?.text).toBe('merged body')
      expect(slides[0].scripture?.secondaryStatus).toBe('merged')
    })

    it('renders split secondary text without empty column', () => {
      const slides = buildScriptureSlides([verse({ verse: 16 })], {
        layout: 'per-verse',
        translationLabel: 'KJV',
        rangeStart: 16,
        rangeEnd: 16,
        arrangement: 'side-by-side',
        alignedSecondaries: [
          {
            status: 'split',
            block: {
              label: 'NIV',
              reference: 'John 3:16-17',
              text: 'split a split b'
            }
          }
        ]
      })
      expect(slides[0].scripture?.secondary?.text).toBe('split a split b')
      expect(slides[0].scripture?.secondaryStatus).toBe('split')
    })
  })
})

describe('scripture slide id helpers', () => {
  it('matches the ids emitted by buildScriptureSlides', () => {
    const v = verse({ verse: 16 })
    expect(perVerseScriptureSlideId(v)).toBe('scripture-KJV-43-3-16')
    expect(
      continuousScriptureSlideId({
        translationId: 'KJV',
        bookNumber: 43,
        chapter: 3,
        rangeStart: 16,
        rangeEnd: 17
      })
    ).toBe('scripture-KJV-43-3-16-17-continuous')
  })
})

describe('gapped scripture slides', () => {
  it('builds per-verse slides with gaps omitted', () => {
    const gapped = [12, 13, 14, 16, 17, 18].map((n) =>
      verse({
        verse: n,
        bookNumber: 11,
        bookName: '1 Kings',
        bookAbbreviation: '1Ki',
        chapter: 11
      })
    )
    const slides = buildScriptureSlides(gapped, {
      layout: 'per-verse',
      translationLabel: 'KJV',
      rangeStart: 12,
      rangeEnd: 18
    })
    expect(slides).toHaveLength(6)
    expect(slides.map((s) => s.id)).not.toContain('scripture-KJV-11-11-15')
    expect(slides[0].text.startsWith('1 Kings 11:12')).toBe(true)
  })
})

describe('song library call shape', () => {
  const verses = [verse({ verse: 16 }), verse({ verse: 17 })]

  it('uses buildScriptureSlides continuous layout like the scripture viewer', () => {
    const slides = buildScriptureSlides(verses, {
      layout: 'continuous',
      translationLabel: 'King James',
      rangeStart: 16,
      rangeEnd: 17
    })
    expect(slides).toHaveLength(1)
    expect(slides[0].id).toBe('scripture-KJV-43-3-16-17-continuous')
    expect(slides[0].text).toContain('King James')
  })
})
