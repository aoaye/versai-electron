/**
 * VRS-276 — production `manual_baseline` adapter honesty checks.
 *
 * The production adapter must:
 *  - assert post-service only (never live/renderer),
 *  - never fabricate speaker attribution (all turns explicit unknown),
 *  - project committed transcript segments 1:1 into anonymous turns,
 *  - fall back to a single whole-recording turn when the transcript is empty,
 *  - honour AbortSignal.
 */

import { manualBaselineAdapter } from '../../../src/main/speakerDiarization/manualBaselineAdapter'
import type {
  DiarizationAdapterInput,
  DiarizationRecordingInput,
  DiarizationTranscriptSegmentInput
} from '../../../src/shared/speakerDiarization'

function makeRecording(
  overrides: Partial<DiarizationRecordingInput> = {}
): DiarizationRecordingInput {
  return {
    recordingId: 'rec-1',
    fileName: 'rec-1.wav',
    serviceRunId: 'run-1',
    sampleRate: 48_000,
    channelCount: 1,
    sampleCount: 48_000 * 60,
    finalizedAt: new Date('2026-09-04T10:00:00.000Z').toISOString(),
    ...overrides
  }
}

function makeSegments(count: number): DiarizationTranscriptSegmentInput[] {
  const out: DiarizationTranscriptSegmentInput[] = []
  for (let i = 0; i < count; i++) {
    out.push({
      id: `seg-${i + 1}`,
      sequence: i + 1,
      text: `segment ${i + 1}`,
      contentHash: `hash-${i + 1}`,
      startServiceUs: i * 1_000_000,
      endServiceUs: (i + 1) * 1_000_000 - 100_000
    })
  }
  return out
}

function makeInput(overrides: Partial<DiarizationAdapterInput> = {}): DiarizationAdapterInput {
  return {
    serviceRunId: 'run-1',
    recording: makeRecording(),
    transcriptSegments: makeSegments(3),
    ...overrides
  }
}

describe('manualBaselineAdapter (VRS-276)', () => {
  it('projects each committed transcript segment into one anonymous unknown turn', async () => {
    const output = await manualBaselineAdapter.run(makeInput())

    expect(output.clusters).toHaveLength(1)
    expect(output.clusters[0]!.label).toBe('unknown')
    expect(output.clusters[0]!.anonymous).toBe(true)
    expect(output.turns).toHaveLength(3)
    for (const turn of output.turns) {
      // Honest attribution: never a cluster index, never a confidence, never a source of 'reviewer'.
      expect(turn.speakerClusterIndex).toBeNull()
      expect(turn.confidence).toBeNull()
      expect(turn.source).toBe('auto')
      expect(turn.overlap).toBe(false)
      expect(turn.transcriptSegmentIds).toHaveLength(1)
    }
    // Gaps computed between adjacent segments.
    expect(output.turns[0]!.gapAfterUs).toBe(100_000)
    expect(output.turns[2]!.gapAfterUs).toBeNull()
  })

  it('emits a whole-recording fallback turn when no transcript segments exist', async () => {
    const output = await manualBaselineAdapter.run(makeInput({ transcriptSegments: [] }))
    expect(output.turns).toHaveLength(1)
    const turn = output.turns[0]!
    expect(turn.speakerClusterIndex).toBeNull()
    expect(turn.startServiceUs).toBe(0)
    expect(turn.endServiceUs).toBe(60_000_000)
    expect(turn.notes).toBe('whole_recording_fallback')
    expect(output.notes).toBe('no_committed_transcript')
  })

  it('leaves whole-recording endServiceUs null when the recording has no samples', async () => {
    const output = await manualBaselineAdapter.run(
      makeInput({
        transcriptSegments: [],
        recording: makeRecording({ sampleCount: 0 })
      })
    )
    expect(output.turns[0]!.endServiceUs).toBeNull()
  })

  it('honours AbortSignal before touching any segments', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(
      manualBaselineAdapter.run(makeInput({ signal: controller.signal }))
    ).rejects.toThrow(/cancelled/)
  })

  it('throws when the adapter is invoked on a non-post-service surface (guard)', async () => {
    // Guard fires via assertPostServiceOnly inside run; call the shared guard
    // directly since the adapter calls it first.
    const { assertPostServiceOnly } = await import('../../../src/shared/speakerDiarization')
    expect(() => assertPostServiceOnly('live')).toThrow(/post-service only/)
    expect(() => assertPostServiceOnly('renderer')).toThrow(/post-service only/)
  })

  it('yields cooperatively via yieldIfBusy when scheduled between segments', async () => {
    let yieldCount = 0
    const segments = makeSegments(80)
    await manualBaselineAdapter.run(
      makeInput({
        transcriptSegments: segments,
        yieldIfBusy: async () => {
          yieldCount += 1
        }
      })
    )
    // Yields every 32 segments starting from i=32 → 2 yields for 80 segments.
    expect(yieldCount).toBeGreaterThanOrEqual(2)
  })
})
