/**
 * Shared adapter contract for post-service diarization profiles (VRS-275).
 *
 * Adapters accept the synthetic session gold and produce predicted turns. The
 * harness never grants adapters access to raw audio (there is none) or the
 * network — the `leakGuard` will trip if any adapter attempts a fetch/request.
 */

import type {
  DiarizationGateDecision,
  DiarizationProfileId
} from '../../../../src/shared/speakerDiarization/diarizationProfile'
import type { DiarizationSyntheticSession } from '../corpus'

export interface DiarizationPredictedSegment {
  readonly startMs: number
  readonly endMs: number
  /** Predicted speaker id; `null` = non-speech / abstention. */
  readonly speakerId: string | null
  /** True when adapter flagged overlap for this region. */
  readonly overlap: boolean
  /** True when adapter emitted "unknown / low confidence". */
  readonly unknown: boolean
}

export interface DiarizationAdapterRunResult {
  readonly profileId: DiarizationProfileId
  readonly status: DiarizationGateDecision | 'ok'
  readonly unavailableReason?: string
  readonly predictions?: readonly DiarizationPredictedSegment[]
  readonly runtime?: {
    readonly processingMs: number
    readonly audioSecs: number
    readonly rssBytes: number
    readonly diskBytes: number
    readonly packageDeltaBytes: number
  }
}

export interface DiarizationAdapter {
  readonly profileId: DiarizationProfileId
  run(session: DiarizationSyntheticSession): Promise<DiarizationAdapterRunResult>
}

export function percentile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return 0
  const idx = Math.min(
    sortedAsc.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedAsc.length) - 1)
  )
  return sortedAsc[idx] ?? 0
}

export function estimateRssBytes(segments: number, bytesPerSegment: number): number {
  return segments * bytesPerSegment + 1_500_000
}
