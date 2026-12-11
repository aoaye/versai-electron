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

  it('respects written sentence boundaries inside each paragraph and across languages', () => {
    expect(recentCommittedLines('He said, “Go.” People listened.\n你们好。请坐下。')).toEqual([
      'He said, “Go.”',
      'People listened.',
      '你们好。',
      '请坐下。'
    ])
  })

  it('wraps long text without spaces, preserving its graphemes and word order', () => {
    const phrase = '主是我的牧者'.repeat(22)
    const lines = recentCommittedLines('好'.repeat(87) + '🙏🏽' + phrase)
    expect(lines[0]).toBe('好'.repeat(87))
    expect(lines[1].startsWith('🙏🏽')).toBe(true)
    expect(lines.every((line) => line.length <= 88)).toBe(true)
    expect(lines.join('')).toBe('好'.repeat(87) + '🙏🏽' + phrase)
  })
})
