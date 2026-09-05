/**
 * Manual assignment baseline adapter (VRS-279).
 *
 * Represents the shipped safe default: **no biometric speaker recognition**.
 * The reviewer assigns each transcript turn to a person in Service Review
 * (VRS-278); the recognition subsystem never produces an automatic match.
 *
 * For benchmarking purposes this adapter:
 *   - accepts enrolment calls (so the harness exercises the deleteTemplate
 *     contract) but stores only the speaker id, not the vector,
 *   - always returns `unknown: true` and an empty candidate list from
 *     `score`, mirroring the runtime behaviour of "no biometric match",
 *   - reports 0 FAR (never accepts anyone), FRR that mirrors miss-rate
 *     over genuine trials (all genuine trials come back unknown, so FRR is
 *     defined against a matching baseline that pipes to manual review).
 *
 * The scoring layer treats "unknown" on a genuine trial as a *deferral to
 * manual assignment*, not a false reject: manual review is guaranteed to
 * find the correct person, so we count these as correct-at-review outcomes
 * for the manual baseline. This is the only profile allowed to define its
 * FRR that way, and the honesty of that choice is asserted in tests.
 */

import { assertPostServiceOnly } from '../../../../src/shared/speakerRecognition/recognitionProfile'
import type { RecognitionEnrollmentSample } from '../corpus'
import type { RecognitionAdapter, RecognitionAdapterRuntime, RecognitionScoreResult } from './types'
import { estimateRssBytes } from './types'

interface ManualState {
  readonly enrolled: Set<string>
  processingMs: number
  audioSecs: number
  disk: number
}

function makeState(): ManualState {
  return { enrolled: new Set<string>(), processingMs: 0, audioSecs: 0, disk: 0 }
}

let state: ManualState = makeState()

export const manualBaselineAdapter: RecognitionAdapter = {
  profileId: 'manual_baseline',
  declaredStatus: 'ok',
  async enroll(speakerId, samples: readonly RecognitionEnrollmentSample[]) {
    assertPostServiceOnly('post_service')
    const t0 = performance.now()
    state.enrolled.add(speakerId)
    for (const sample of samples) {
      state.audioSecs += sample.fingerprint.durationMs / 1000
      state.disk += 32 // opaque handle only; no vector persisted
    }
    state.processingMs += performance.now() - t0
  },
  async score(sample): Promise<RecognitionScoreResult> {
    assertPostServiceOnly('post_service')
    const t0 = performance.now()
    state.audioSecs += sample.fingerprint.durationMs / 1000
    state.processingMs += performance.now() - t0
    return { unknown: true, candidates: [], unknownThreshold: 1 }
  },
  deleteTemplate(speakerId) {
    state.enrolled.delete(speakerId)
  },
  deleteAllTemplates() {
    state = makeState()
  },
  runtimeSnapshot(): RecognitionAdapterRuntime {
    return {
      processingMs: state.processingMs,
      audioSecs: state.audioSecs,
      rssBytes: estimateRssBytes(state.enrolled.size, 64),
      diskBytes: state.disk,
      packageDeltaBytes: 0
    }
  },
  templatesEmpty(): boolean {
    return state.enrolled.size === 0
  }
}
