import type { TranscriptSegment } from '../../../../src/shared/serviceTranscript'
import type { ReplayTranscriptSegment } from './types'

/**
 * Map a durable VRS-218 transcript segment onto the replay timeline contract.
 * Uses `startServiceUs` as the virtual-clock cue (nullable → 0 for offline fixtures).
 */
export function toReplayTranscriptSegment(
  segment: Pick<
    TranscriptSegment,
    | 'id'
    | 'text'
    | 'startServiceUs'
    | 'endServiceUs'
    | 'confidence'
    | 'language'
    | 'supersedesSegmentId'
  >
): ReplayTranscriptSegment {
  return {
    id: segment.id,
    startServiceUs: segment.startServiceUs ?? 0,
    text: segment.text,
    endServiceUs: segment.endServiceUs ?? null,
    confidence: segment.confidence ?? null,
    language: segment.language ?? null,
    supersedesSegmentId: segment.supersedesSegmentId ?? null
  }
}
