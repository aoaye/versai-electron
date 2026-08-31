import { lyricsToSlides } from '../../../src/renderer/src/utils/lyricsToSlides'

describe('lyricsToSlides split rules (VRS-124)', () => {
  it('returns empty for null, undefined, and empty lyrics', () => {
    expect(lyricsToSlides(null, 'song-1')).toEqual([])
    expect(lyricsToSlides(undefined, 'song-1')).toEqual([])
    expect(lyricsToSlides('', 'song-1')).toEqual([])
  })

  it('preserves blank-line stanza split for unmarked lyrics when rules are empty', () => {
    expect(lyricsToSlides('Amazing grace\nHow sweet the sound', 'song-1')).toEqual([
      { id: 'song-1-1', text: 'Amazing grace\nHow sweet the sound' }
    ])
    const lyrics = 'Verse one\n\nChorus here\n\n\nVerse two'
    expect(lyricsToSlides(lyrics, 'preview')).toEqual([
      { id: 'preview-1', text: 'Verse one' },
      { id: 'preview-2', text: 'Chorus here' },
      { id: 'preview-3', text: 'Verse two' }
    ])
  })

  it('uses section markers as boundaries; markers never appear in slide text', () => {
    const lyrics = '[verse]\nLine one\n\n[chorus]\nChorus line'
    const slides = lyricsToSlides(lyrics, 's')
    expect(slides.map((s) => s.text)).toEqual(['Line one', 'Chorus line'])
    expect(slides.every((s) => !s.text?.includes('['))).toBe(true)
    expect(slides[0]?.roleContent?.section).toBe('Verse 1')
    expect(slides[1]?.roleContent?.section).toBe('Chorus 1')
  })

  it('produces two-line slides when linesPerSlide is 2 within a section', () => {
    const lyrics = '[verse]\nLine one\nLine two\nLine three\nLine four'
    const slides = lyricsToSlides(lyrics, 'song', { splitRules: { linesPerSlide: 2 } })
    expect(slides.map((s) => s.text)).toEqual(['Line one\nLine two', 'Line three\nLine four'])
    expect(slides.every((s) => s.roleContent?.section === 'Verse 1')).toBe(true)
  })

  it('applies maxLines before measurement as an earlier cap', () => {
    const lyrics = 'A\nB\nC\nD'
    const slides = lyricsToSlides(lyrics, 'x', {
      splitRules: { linesPerSlide: 4, maxLines: 2 }
    })
    expect(slides.map((s) => s.text)).toEqual(['A\nB', 'C\nD'])
  })

  it('skips empty sections', () => {
    const lyrics = '[verse]\n\n\n[chorus]\nSung line'
    const slides = lyricsToSlides(lyrics, 'e')
    expect(slides.map((s) => s.text)).toEqual(['Sung line'])
    expect(slides[0]?.roleContent?.section).toBe('Chorus 1')
  })

  it('section headers never appear mid-slide body', () => {
    const lyrics = '[verse]\nAlpha\nBeta\n[chorus]\nGamma\nDelta'
    const slides = lyricsToSlides(lyrics, 'm', { splitRules: { linesPerSlide: 2 } })
    for (const slide of slides) {
      expect(slide.text).not.toMatch(/\[verse\]|\[chorus\]/i)
      expect(slide.text).not.toContain('[')
    }
    expect(slides[0]?.roleContent?.section).toBe('Verse 1')
    expect(slides[1]?.roleContent?.section).toBe('Chorus 1')
  })

  it('keeps pre-marker lyrics as slides (unmarked intro)', () => {
    const lyrics = 'Spoken intro line\nSecond intro line\n[verse]\nVerse line one\nVerse line two'
    const slides = lyricsToSlides(lyrics, 'pre')
    expect(slides.map((s) => s.text)).toEqual([
      'Spoken intro line\nSecond intro line',
      'Verse line one\nVerse line two'
    ])
    expect(slides[0]?.roleContent?.section).toBeUndefined()
    expect(slides[1]?.roleContent?.section).toBe('Verse 1')

    const withRules = lyricsToSlides(lyrics, 'pre2', { splitRules: { linesPerSlide: 1 } })
    expect(withRules.map((s) => s.text)).toEqual([
      'Spoken intro line',
      'Second intro line',
      'Verse line one',
      'Verse line two'
    ])
  })
})
