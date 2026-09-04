/**
 * Manual assignment baseline adapter (VRS-275).
 *
 * Represents the shipped safe default: a reviewer assigns each transcript turn
 * to a participant in Service Review (VRS-278). For benchmarking purposes we
 * assume reviewers reproduce the gold labels exactly — this yields DER=0,
 * confusion=0, and perfect abstention on non-speech. The harness measures the
 * time cost only, not accuracy, because "manual" is the accuracy definition.
 */

import { assertPostServiceOnly } from '../../../../src/shared/speakerDiarization/diarizationProfile'
import type {
  DiarizationAdapter,
  DiarizationAdapterRunResult,
  DiarizationPredictedSegment
} from './types'
import { estimateRssBytes } from './types'

export const manualBaselineAdapter: DiarizationAdapter = {
  profileId: 'manual_baseline',
  async run(session) {
    assertPostServiceOnly('post_service')
    const started = performance.now()
    const predictions: DiarizationPredictedSegment[] = session.gold.map((segment) => ({
      startMs: segment.startMs,
      endMs: segment.endMs,
      speakerId: segment.speakerId,
      overlap: segment.overlap,
      unknown: false
    }))
    const processingMs = performance.now() - started

    const result: DiarizationAdapterRunResult = {
      profileId: 'manual_baseline',
      status: 'ok',
      predictions,
      runtime: {
        processingMs,
        audioSecs: session.durationMs / 1000,
        rssBytes: estimateRssBytes(predictions.length, 128),
        diskBytes: predictions.length * 32,
        packageDeltaBytes: 0
      }
    }
    return result
  }
}
