import {
  runSherpaDiarizationInProcess,
  type SherpaDiarizationSegment
} from '../../../src/main/speakerDiarization/sherpaSpeakerDiarizationRunner'
import { reconcileFragments } from '../../../src/main/speakerDiarization/voiceIntervals'

const second = 1_000_000
const run = async (
  spans: SherpaDiarizationSegment[],
  transcript = true,
  extractCentroids = false
): ReturnType<typeof runSherpaDiarizationInProcess> => {
  let index = 0
  return runSherpaDiarizationInProcess(
    {
      serviceRunId: 'run',
      recording: {
        recordingId: 'id',
        fileName: 'panel.wav',
        serviceRunId: 'run',
        sampleRate: 16000,
        channelCount: 1,
        sampleCount: 60 * 16000,
        finalizedAt: '2026-01-01',
        serviceTimeOriginUs: second
      },
      transcriptSegments: transcript
        ? [
            {
              id: 'line',
              sequence: 1,
              text: 'Panel',
              contentHash: 'h',
              startServiceUs: second,
              endServiceUs: 61 * second
            }
          ]
        : []
    },
    {
      recordingsDir: '.',
      extractCentroids,
      modelPaths: { segmentationModel: 'seg', embeddingModel: 'emb' },
      audioLoader: () => ({ sampleRate: 16000, samples: new Float32Array(60 * 16000) }),
      sherpaModule: {
        OfflineSpeakerDiarization: jest.fn(() => ({ process: () => spans })),
        SpeakerEmbeddingExtractor: jest.fn(() => ({
          createStream: () => ({ acceptWaveform: () => {}, inputFinished: () => {} }),
          isReady: () => true,
          compute: () => {
            const v = new Float32Array(3)
            v[index++ % 3] = 1
            return v
          }
        }))
      }
    }
  )
}

it.each([true, false])(
  'keeps three hosts and reconciles 17 matching fragments with transcript=%s',
  async (transcript) => {
    const panel = Array.from({ length: 3 }, (_, speaker) => ({
      speaker,
      start: speaker * 12,
      end: speaker * 12 + 12
    }))
    const fragments = Array.from({ length: 17 }, (_, i) => ({
      speaker: i + 3,
      start: 36 + i,
      end: 37 + i
    }))
    const result = await run([...panel, ...fragments], transcript)
    expect(result.usedFallback).toBe(false)
    expect(result.centroids).toEqual([])
    expect(result.output.clusters).toHaveLength(3)
    expect(result.output.turns.map((t) => t.speakerClusterIndex)).toEqual(
      Array.from({ length: 20 }, (_, i) => i % 3)
    )
    expect(result.output.turns.every((t) => !t.overlap)).toBe(true)
  }
)

it('preserves sequential changes and isolates simultaneous speech inside a long transcript line', async () => {
  const { output } = await run([
    { start: 4, end: 10, speaker: 2 },
    { start: 0, end: 6, speaker: 0 },
    { start: 2, end: 3, speaker: 0 },
    { start: 10, end: 15, speaker: 3 }
  ])
  expect(
    output.turns.map((t) => [
      t.startServiceUs! / second,
      t.endServiceUs! / second,
      t.speakerClusterIndex,
      t.overlap
    ])
  ).toEqual([
    [1, 5, 0, false],
    [5, 7, null, true],
    [7, 11, 1, false],
    [11, 16, 2, false]
  ])
  expect(output.turns.every((t) => t.transcriptSegmentIds.join() === 'line')).toBe(true)
})

it.each([true, false])(
  'does not fabricate a person in group-only audio with transcript=%s',
  async (transcript) => {
    const result = await run(
      [0, 1].map((speaker) => ({ start: 0, end: 4, speaker })),
      transcript,
      true
    )
    expect(result.usedFallback).toBe(false)
    expect(result.output.clusters).toEqual([])
    expect(result.centroids).toEqual([])
    expect(result.output.turns).toMatchObject([{ speakerClusterIndex: null, overlap: true }])
  }
)

it('keeps one solo voice across duplicate detections, silence and clipped endpoints', async () => {
  const { output } = await run([
    { start: -1, end: 10, speaker: 1 },
    { start: 3, end: 6, speaker: 1 },
    { start: 12, end: 65, speaker: 1 }
  ])
  expect(output.clusters).toHaveLength(1)
  expect(output.turns).toMatchObject([
    { overlap: false, startServiceUs: second, gapAfterUs: 2 * second },
    { overlap: false, endServiceUs: 61 * second }
  ])
})

it('preserves ambiguous fragments and distinct short guests', () => {
  const samples = [
    { speaker: 0, start: 0, end: 12 },
    { speaker: 1, start: 12, end: 24 },
    { speaker: 2, start: 24, end: 27 },
    { speaker: 3, start: 27, end: 28 }
  ]
  const vectors = [
    [1, 0, 0],
    [0.99, 0.01, 0],
    [1, 0, 0],
    [0, 0, 1]
  ]
  expect(
    reconcileFragments(samples, () =>
      vectors.map((vector, id) => ({
        clusterLabel: String(id),
        dimension: 3,
        segmentCount: 1,
        vector
      }))
    )
  ).toEqual(new Map())
})
