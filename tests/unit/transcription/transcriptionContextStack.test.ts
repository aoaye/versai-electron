import { TranscriptionContextStack } from '../../../src/main/transcription/transcriptionContextStack'

describe('TranscriptionContextStack', () => {
  it('loads book display names only in scripture mode', () => {
    const stack = new TranscriptionContextStack({
      listBookDisplayNames: () => ['Habakkuk', 'Philemon']
    })
    const song = stack.applyLayers({ mode: 'song', session: ['Opener'] })
    expect(song.vocabulary).not.toContain('Habakkuk')

    const scripture = stack.applyLayers({ mode: 'scripture' })
    expect(scripture.vocabulary).toEqual(expect.arrayContaining(['Habakkuk', 'Philemon']))
    expect(scripture.vocabulary).toContain('Opener')
  })

  it('updates the session layer without dropping mode', () => {
    const stack = new TranscriptionContextStack({
      listBookDisplayNames: () => ['John']
    })
    stack.applyLayers({ mode: 'scripture', session: ['Old title'] })
    const next = stack.applyLayers({ session: ['New series title'] })
    expect(next.vocabulary).toEqual(expect.arrayContaining(['New series title', 'John']))
    expect(next.vocabulary).not.toContain('Old title')
  })

  it('keeps customVocabulary non-evictable across reset and >120 dynamic tokens, suppressed in song mode', () => {
    const stack = new TranscriptionContextStack({
      listBookDisplayNames: () => ['Habakkuk']
    })
    stack.setCustomVocabulary(['Livingstone Church', 'Pastor Adeyemi'])

    const hugeSession = Array.from({ length: 150 }, (_, i) => `SessionToken${i}`)
    const afterChurn = stack.applyLayers({ mode: 'sermon', session: hugeSession })
    expect(afterChurn.customVocabulary).toEqual(['Livingstone Church', 'Pastor Adeyemi'])
    expect(afterChurn.vocabulary).toHaveLength(120)

    const inSong = stack.enterSongContext(['Amazing grace'], 'Amazing Grace')
    expect(inSong.mode).toBe('song')
    expect(inSong.customVocabulary).toBeUndefined()

    const afterSong = stack.exitSongContext()
    expect(afterSong.customVocabulary).toEqual(['Livingstone Church', 'Pastor Adeyemi'])

    const afterReset = stack.reset()
    expect(afterReset.customVocabulary).toEqual(['Livingstone Church', 'Pastor Adeyemi'])
  })
})
