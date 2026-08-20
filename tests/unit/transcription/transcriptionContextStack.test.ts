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
})
