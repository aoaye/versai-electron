import { lyricsToSlides } from '../../../src/renderer/src/utils/lyricsToSlides'

describe('lyricsToSlides', () => {
  it('returns empty for null, undefined, and empty lyrics', () => {
    expect(lyricsToSlides(null, 'song-1')).toEqual([])
    expect(lyricsToSlides(undefined, 'song-1')).toEqual([])
    expect(lyricsToSlides('', 'song-1')).toEqual([])
  })

  it('makes a single slide when there are no blank-line splits', () => {
    expect(lyricsToSlides('Amazing grace\nHow sweet the sound', 'song-1')).toEqual([
      { id: 'song-1-1', text: 'Amazing grace\nHow sweet the sound' }
    ])
  })

  it('splits on blank lines and prefixes ids from 1', () => {
    const lyrics = 'Verse one\n\nChorus here\n\n\nVerse two'
    expect(lyricsToSlides(lyrics, 'preview')).toEqual([
      { id: 'preview-1', text: 'Verse one' },
      { id: 'preview-2', text: 'Chorus here' },
      { id: 'preview-3', text: 'Verse two' }
    ])
  })

  it('strips section markers but keeps blank-line boundaries', () => {
    const lyrics = '[verse]\nLine one\n\n[chorus]\nChorus line'
    expect(lyricsToSlides(lyrics, 's')).toEqual([
      { id: 's-1', text: 'Line one' },
      { id: 's-2', text: 'Chorus line' }
    ])
  })
})
