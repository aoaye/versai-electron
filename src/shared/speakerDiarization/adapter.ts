/**
 * Production-side diarization adapter contract (VRS-276).
 *
 * The benchmark harness in `scripts/diarization-benchmark/` has its own
 * `DiarizationAdapter` type that consumes synthetic gold labels; that adapter
 * MUST NOT be imported into the app because it reads reference speakers.
 *
 * The production adapter operates on the honest inputs the app can produce
 * post-service: committed transcript segments from the retained transcript
 * generation, plus a finalized recording sidecar. It never receives raw audio
 * or any speaker identity — output labels remain anonymous (`unknown` for
 * `manual_baseline`; reviewer edits happen out-of-band in VRS-278).
 */

import type { DiarizationProfileId } from './diarizationProfile'
import type { DiarizationAdapterOutput } from './diarizationRun'

/**
 * Minimal transcript segment slice the production adapter cares about. We
 * intentionally do NOT ship the full `TranscriptSegment` type to keep this
 * contract usable from the shared module (which cannot import the DB layer).
 */
export interface DiarizationTranscriptSegmentInput {
  readonly id: string
  readonly sequence: number
  readonly text: string
  readonly contentHash: string
  readonly startServiceUs: number | null
  readonly endServiceUs: number | null
}

export interface DiarizationRecordingInput {
  readonly recordingId: string
  readonly fileName: string
  readonly serviceRunId: string
  readonly sampleRate: number
  readonly channelCount: number
  readonly sampleCount: number
  readonly finalizedAt: string
  readonly serviceTimeOriginUs?: number
}

export interface DiarizationAdapterInput {
  readonly serviceRunId: string
  readonly recording: DiarizationRecordingInput
  readonly transcriptSegments: readonly DiarizationTranscriptSegmentInput[]
  readonly signal?: AbortSignal
  /**
   * Cooperative yield used by the host to defer to Live workloads. Adapters
   * should await this between chunks (host injects `waitUntilQuiet`).
   */
  readonly yieldIfBusy?: () => Promise<void>
}

export interface DiarizationAdapter {
  readonly profileId: DiarizationProfileId
  run(input: DiarizationAdapterInput): Promise<DiarizationAdapterOutput>
}
