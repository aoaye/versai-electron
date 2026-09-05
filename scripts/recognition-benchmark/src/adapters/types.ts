/**
 * Shared adapter contract for post-service speaker recognition profiles
 * (VRS-279).
 *
 * Adapters must implement three operations:
 *
 *   - `enroll(speakerId, samples)` — build an in-memory template from the
 *     given enrolment samples. The template must never leave harness memory,
 *     never be written to disk outside the harness, and never be surfaced
 *     via any adapter method.
 *   - `score(sample, options)` — score a trial sample against the currently
 *     enrolled speakers; return a top-k of candidates with calibrated
 *     confidence scores plus an explicit `unknown` verdict when appropriate.
 *   - `deleteTemplate(speakerId)` — drop the template for a single speaker
 *     from memory. `deleteAllTemplates()` clears the entire cache and is
 *     invoked by the harness at the end of every run.
 *
 * The `leakGuard` will trip if any adapter attempts a fetch/http.request
 * (adapters have no reason to touch the network).
 */

import type {
  SpeakerRecognitionGateDecision,
  SpeakerRecognitionProfileId
} from '../../../../src/shared/speakerRecognition/recognitionProfile'
import type { RecognitionEnrollmentSample, RecognitionTrialSample } from '../corpus'

export interface RecognitionScoreCandidate {
  readonly speakerId: string
  /** Confidence in [0, 1]. Higher = more likely match. */
  readonly score: number
}

export interface RecognitionScoreResult {
  /** True when the adapter judged the trial to be an out-of-set speaker. */
  readonly unknown: boolean
  /** Top-k candidate list, sorted descending by score. */
  readonly candidates: readonly RecognitionScoreCandidate[]
  /** Optional adapter-specific unknown threshold used for the decision. */
  readonly unknownThreshold?: number
}

export interface RecognitionAdapterRuntime {
  readonly processingMs: number
  readonly audioSecs: number
  readonly rssBytes: number
  readonly diskBytes: number
  readonly packageDeltaBytes: number
}

export interface RecognitionAdapter {
  readonly profileId: SpeakerRecognitionProfileId
  /**
   * Static declaration of what this adapter would report if it were run
   * end-to-end. Used by the harness to skip work for UNAVAILABLE / BLOCKED
   * profiles without silently pretending they measured something.
   */
  readonly declaredStatus: SpeakerRecognitionGateDecision | 'ok'
  readonly declaredUnavailableReason?: string

  enroll(speakerId: string, samples: readonly RecognitionEnrollmentSample[]): Promise<void>
  score(
    sample: RecognitionTrialSample,
    options: { readonly topK: number; readonly enrolledSpeakerIds: readonly string[] }
  ): Promise<RecognitionScoreResult>
  deleteTemplate(speakerId: string): void
  deleteAllTemplates(): void
  /** Snapshot of runtime counters for the last completed batch. */
  runtimeSnapshot(): RecognitionAdapterRuntime
  /** Returns true only when every template has been dropped. */
  templatesEmpty(): boolean
}

export function percentile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return 0
  const idx = Math.min(
    sortedAsc.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedAsc.length) - 1)
  )
  return sortedAsc[idx] ?? 0
}

export function estimateRssBytes(trials: number, bytesPerTrial: number): number {
  return trials * bytesPerTrial + 1_500_000
}
