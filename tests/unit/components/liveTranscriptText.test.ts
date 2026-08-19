import { recentCommittedLines } from '../../../src/renderer/src/components/workspace/liveTranscriptText'

describe('recentCommittedLines', () => {
  it('returns the last sentences from a single paragraph', () => {
    expect(recentCommittedLines('One. Two. Three.')).toEqual(['One.', 'Two.', 'Three.'])
  })

  it('keeps only the most recent lines', () => {
    const text = Array.from({ length: 12 }, (_, i) => `Line ${i + 1}.`).join(' ')
    expect(recentCommittedLines(text)).toHaveLength(8)
    expect(recentCommittedLines(text)[0]).toBe('Line 5.')
  })
})
