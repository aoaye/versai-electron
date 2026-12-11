import { precedingSpeechGapMs } from '../../../src/shared/liveSuggestions/speechGap'
import type { VadEvent } from '../../../src/shared/audioVad'

const event = (
  type: VadEvent['type'],
  audioTimeMs: number,
  reason: VadEvent['reason'] = 'vad'
): VadEvent => ({
  type,
  audioTimeMs,
  wallTimeMs: 42,
  backend: 'silero',
  reason
})

describe('captured speech gaps', () => {
  const edges = [event('speechEnd', 1200), event('speechStart', 2100)]
  it('aligns the capture clock including pre-roll and ignores wall-clock stalls', () => {
    expect(precedingSpeechGapMs(edges, 1800)).toBe(900)
    expect(precedingSpeechGapMs(edges, 7000)).toBeUndefined()
    expect(precedingSpeechGapMs([], 1800)).toBeUndefined()
    expect(
      precedingSpeechGapMs([event('speechEnd', 1200, 'reset'), edges[1]], 1800)
    ).toBeUndefined()
  })
})
