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
        versionSuffix: 'KJV',
        rangeStart: 1,
        rangeEnd: 1
      })
    ).toEqual([])
  })

  it('builds one slide per verse and uses translationId in the body', () => {
    const slides = buildScriptureSlides(verses, {
      layout: 'per-verse',
      versionSuffix: 'King James',
      rangeStart: 16,
      rangeEnd: 17
    })
    expect(slides).toHaveLength(2)
    expect(slides[0]).toEqual({
      id: 'scripture-KJV-43-3-16',
      text: 'John 3:16 (KJV)\n\ntext 16'
    })
    expect(slides[1].id).toBe('scripture-KJV-43-3-17')
    expect(slides[0].text).not.toContain('King James')
  })

  it('builds a single continuous slide using versionSuffix in the body', () => {
    const slides = buildScriptureSlides(verses, {
      layout: 'continuous',
      versionSuffix: 'King James',
      rangeStart: 16,
      rangeEnd: 17
    })
    expect(slides).toHaveLength(1)
    expect(slides[0].id).toBe('scripture-KJV-43-3-16-17-continuous')
    expect(slides[0].text).toBe('John 3:16-17 (King James)\n\n[16] text 16 [17] text 17')
  })

  it('uses a single-verse range label when only one verse is passed', () => {
    const slides = buildScriptureSlides([verse({ verse: 16 })], {
      layout: 'continuous',
      versionSuffix: 'KJV',
      rangeStart: 16,
      rangeEnd: 16
    })
    expect(slides[0].text.startsWith('John 3:16 (KJV)')).toBe(true)
    expect(slides[0].id).toBe('scripture-KJV-43-3-16-16-continuous')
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

describe('song library call shape', () => {
  const verses = [verse({ verse: 16 }), verse({ verse: 17 })]

  it('uses buildScriptureSlides continuous layout like the scripture viewer', () => {
    const slides = buildScriptureSlides(verses, {
      layout: 'continuous',
      versionSuffix: 'King James',
      rangeStart: 16,
      rangeEnd: 17
    })
    expect(slides).toHaveLength(1)
    expect(slides[0].id).toBe('scripture-KJV-43-3-16-17-continuous')
    expect(slides[0].text).toContain('King James')
  })
})
