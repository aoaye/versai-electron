/**
 * Production `manual_baseline` diarization adapter (VRS-276).
 *
 * IMPORTANT: This is NOT the benchmark adapter in
 * `scripts/diarization-benchmark/src/adapters/manualBaseline.ts` — that one
 * reads gold labels. The production adapter operates only on the honest
 * inputs the app can produce post-service:
 *
 *   - the committed `transcript_segments` for the retained transcript, and
 *   - the finalized recording sidecar for that service run.
 *
 * It emits exactly one anonymous `unknown` cluster and one turn per committed
 * transcript segment (or a single whole-recording turn when no transcript is
 * available). No confidence, no attribution, no embedding — reviewers assign
 * speakers to turns in VRS-278.
 */

import {
  DIARIZATION_UNKNOWN_CLUSTER_LABEL,
  assertPostServiceOnly,
  type DiarizationAdapter,
  type DiarizationAdapterInput,
  type DiarizationAdapterOutput,
  type DiarizationAdapterTurnInput
} from '../../shared/speakerDiarization'

function totalDurationUs(input: DiarizationAdapterInput): number | null {
  if (input.recording.sampleRate <= 0 || input.recording.sampleCount <= 0) return null
  return Math.floor((input.recording.sampleCount / input.recording.sampleRate) * 1_000_000)
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error('Diarization run cancelled')
    err.name = 'AbortError'
    throw err
  }
}

export const manualBaselineAdapter: DiarizationAdapter = {
  profileId: 'manual_baseline',
  async run(input): Promise<DiarizationAdapterOutput> {
    assertPostServiceOnly('post_service')
    throwIfAborted(input.signal)

    const cluster = {
      label: DIARIZATION_UNKNOWN_CLUSTER_LABEL,
      anonymous: true as const,
      sourceTurnCount: 0
    }

    // Whole-recording fallback: no committed transcript → single unknown turn.
    if (input.transcriptSegments.length === 0) {
      const totalUs = totalDurationUs(input)
      const originUs = input.recording.serviceTimeOriginUs ?? 0
      return {
        clusters: [cluster],
        turns: [
          {
            speakerClusterIndex: null,
            source: 'auto',
            transcriptSegmentIds: [],
            startServiceUs: originUs,
            endServiceUs: totalUs != null ? originUs + totalUs : null,
            overlap: false,
            gapAfterUs: null,
            confidence: null,
            notes: 'whole_recording_fallback'
          }
        ],
        notes: 'no_committed_transcript'
      }
    }

    // Otherwise: one anonymous turn per committed transcript segment. We do
    // NOT attempt to cluster (that would be fabricated attribution).
    const sorted = [...input.transcriptSegments].sort((a, b) => a.sequence - b.sequence)
    const turns: DiarizationAdapterTurnInput[] = []
    for (let i = 0; i < sorted.length; i += 1) {
      throwIfAborted(input.signal)
      if (input.yieldIfBusy && i > 0 && i % 32 === 0) {
        await input.yieldIfBusy()
      }
      const current = sorted[i]!
      const next = sorted[i + 1]
      const gap =
        next && current.endServiceUs !== null && next.startServiceUs !== null
          ? Math.max(0, next.startServiceUs - current.endServiceUs)
          : null
      turns.push({
        speakerClusterIndex: null,
        source: 'auto',
        transcriptSegmentIds: [current.id],
        startServiceUs: current.startServiceUs,
        endServiceUs: current.endServiceUs,
        overlap: false,
        gapAfterUs: gap,
        confidence: null,
        notes: null
      })
    }

    return {
      clusters: [{ ...cluster, sourceTurnCount: 0 }],
      turns,
      notes: 'manual_baseline_transcript_projection'
    }
  }
}
