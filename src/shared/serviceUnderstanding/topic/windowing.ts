import type { TopicDetectionPolicy } from './policy'
import type { TopicPhaseSegment, TopicTranscriptSegment } from './types'

export interface SpokenTeachingInterval {
  startServiceUs: number
  endServiceUs: number
  phaseSegmentIds: string[]
}

export interface TopicWindow {
  index: number
  startServiceUs: number
  endServiceUs: number
  segmentIds: string[]
  text: string
}

/**
 * Collect half-open spoken-teaching intervals from timeline PHASE segments.
 */
export function collectSpokenTeachingIntervals(
  phaseSegments: readonly TopicPhaseSegment[],
  spokenPhases: readonly string[]
): SpokenTeachingInterval[] {
  const allowed = new Set(spokenPhases)
  const intervals: SpokenTeachingInterval[] = []

  for (const segment of phaseSegments) {
    if (segment.kind !== 'PHASE') continue
    if (!segment.phase || !allowed.has(segment.phase)) continue
    const end = segment.endServiceUs
    if (end == null || end <= segment.startServiceUs) continue
    intervals.push({
      startServiceUs: segment.startServiceUs,
      endServiceUs: end,
      phaseSegmentIds: [segment.id]
    })
  }

  intervals.sort((a, b) => a.startServiceUs - b.startServiceUs)

  // Merge overlapping / abutting intervals
  const merged: SpokenTeachingInterval[] = []
  for (const interval of intervals) {
    const last = merged[merged.length - 1]
    if (last && interval.startServiceUs <= last.endServiceUs) {
      last.endServiceUs = Math.max(last.endServiceUs, interval.endServiceUs)
      last.phaseSegmentIds.push(...interval.phaseSegmentIds)
    } else {
      merged.push({ ...interval, phaseSegmentIds: [...interval.phaseSegmentIds] })
    }
  }
  return merged
}

function segmentOverlaps(segment: TopicTranscriptSegment, startUs: number, endUs: number): boolean {
  const segStart = segment.startServiceUs ?? 0
  const segEnd = segment.endServiceUs ?? segStart
  return segStart < endUs && segEnd > startUs
}

/**
 * Build fixed-size windows over transcript segments that overlap spoken-teaching intervals.
 */
export function buildTopicWindows(
  intervals: readonly SpokenTeachingInterval[],
  transcriptSegments: readonly TopicTranscriptSegment[],
  policy: TopicDetectionPolicy
): TopicWindow[] {
  const windows: TopicWindow[] = []
  let windowIndex = 0
  const windowSize = Math.max(1, policy.windowSizeServiceUs)

  for (const interval of intervals) {
    let cursor = interval.startServiceUs
    while (cursor < interval.endServiceUs) {
      const windowEnd = Math.min(cursor + windowSize, interval.endServiceUs)
      const overlapping = transcriptSegments.filter((seg) =>
        segmentOverlaps(seg, cursor, windowEnd)
      )
      if (overlapping.length > 0) {
        const text = overlapping
          .map((s) => s.text.trim())
          .filter(Boolean)
          .join(' ')
        if (text.length > 0) {
          windows.push({
            index: windowIndex,
            startServiceUs: cursor,
            endServiceUs: windowEnd,
            segmentIds: overlapping.map((s) => s.id),
            text
          })
          windowIndex += 1
        }
      }
      cursor = windowEnd
    }
  }

  return windows
}
