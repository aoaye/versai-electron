import {
  mergeSlidingWindowText,
  SlidingWindowHypothesisNormalizer
} from '../../../src/main/transcription/slidingWindowMerger'

describe('slidingWindowMerger (VRS-314)', () => {
  it('merges shifted overlapping window text via suffix-prefix overlap', () => {
    expect(mergeSlidingWindowText('hello world', 'world foo bar')).toBe('hello world foo bar')
  })

  it('returns the latest window when there is no textual overlap', () => {
    expect(mergeSlidingWindowText('hello world', 'goodbye all')).toBe('goodbye all')
  })

  it('builds a monotonic utterance estimate across hops', () => {
    const normalizer = new SlidingWindowHypothesisNormalizer()
    expect(normalizer.normalize('in the beginning god', 0)).toBe('in the beginning god')
    expect(normalizer.normalize('beginning god created', 500)).toBe('in the beginning god created')
    expect(normalizer.normalize('god created the heavens', 1000)).toBe(
      'in the beginning god created the heavens'
    )
  })
})
