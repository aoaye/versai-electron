import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  computeNormalizedCentroid,
  cosineSimilarity,
  loadRunClusterCentroids,
  matchCentroidAgainstStored,
  purgeRunClusterCentroids,
  saveRunClusterCentroids,
  type ClusterCentroidEntry
} from '../../../src/main/speakerDiarization/clusterCentroidStore'
import {
  createSherpaSpeakerDiarizationAdapter,
  readWavMono16k
} from '../../../src/main/speakerDiarization/sherpaSpeakerDiarizationAdapter'
import {
  WORSHIP_CLUSTER_LABEL,
  WORSHIP_GUARD_NOTE,
  extractActiveSongSpans,
  isSpanGuardedAsWorship,
  maskWorshipAudio
} from '../../../src/main/speakerDiarization/worshipSpanGuard'
import type { ServiceEvent } from '../../../src/shared/serviceEvents'
import type { DiarizationAdapterInput } from '../../../src/shared/speakerDiarization'

function writePcm16Wav(
  filePath: string,
  sampleRate: number,
  channels: number,
  durationSec: number
): void {
  const frames = Math.round(sampleRate * durationSec)
  const dataBytes = frames * channels * 2
  const buf = Buffer.alloc(44 + dataBytes)
  buf.write('RIFF', 0, 'ascii')
  buf.writeUInt32LE(36 + dataBytes, 4)
  buf.write('WAVE', 8, 'ascii')
  buf.write('fmt ', 12, 'ascii')
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(channels, 22)
  buf.writeUInt32LE(sampleRate, 24)
  buf.writeUInt32LE(sampleRate * channels * 2, 28)
  buf.writeUInt16LE(channels * 2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36, 'ascii')
  buf.writeUInt32LE(dataBytes, 40)
  for (let i = 0; i < frames; i += 1) {
    const sample = Math.round(0.25 * 32767 * Math.sin((2 * Math.PI * 220 * i) / sampleRate))
    for (let c = 0; c < channels; c += 1) {
      buf.writeInt16LE(sample, 44 + (i * channels + c) * 2)
    }
  }
  fs.writeFileSync(filePath, buf)
}

function makeEvent(
  overrides: Partial<ServiceEvent> &
    Pick<ServiceEvent, 'id' | 'sequence' | 'eventType' | 'startMs' | 'payload'>
): ServiceEvent {
  return {
    serviceRunId: 'run-1',
    dataLevel: 'FACTUAL',
    source: 'OPERATOR',
    endMs: null,
    observedAt: new Date('2026-12-01T10:00:00Z'),
    confidence: null,
    parentEventId: null,
    supersedesEventId: null,
    createdAt: new Date('2026-12-01T10:00:00Z'),
    ...overrides
  }
}

describe('AI-08 sanctuary speaker diarization', () => {
  let tmpDir: string

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'versai-ai08-'))
  })

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  it('extracts and masks active song / choir spans from events and timeline', () => {
    const events: ServiceEvent[] = [
      makeEvent({
        id: 'e1',
        sequence: 1,
        eventType: 'AGENDA_ITEM_DISPLAYED',
        startMs: 15_000,
        payload: { payloadVersion: 1, itemId: 'song-1', itemType: 'song', title: 'Worship' }
      }),
      makeEvent({
        id: 'e2',
        sequence: 2,
        eventType: 'LYRIC_TRACKER_STATE_CHANGED',
        startMs: 20_000,
        payload: {
          payloadVersion: 1,
          mode: 'tracking',
          policyVersion: 1,
          sourceEventIds: []
        }
      }),
      makeEvent({
        id: 'e3',
        sequence: 3,
        eventType: 'AGENDA_ITEM_DISPLAYED',
        startMs: 25_000,
        payload: { payloadVersion: 1, itemId: 'sermon-1', itemType: 'scripture', title: 'Sermon' }
      }),
      makeEvent({
        id: 'e4',
        sequence: 4,
        eventType: 'LYRIC_TRACKER_STATE_CHANGED',
        startMs: 25_000,
        payload: {
          payloadVersion: 1,
          mode: 'idle',
          policyVersion: 1,
          sourceEventIds: []
        }
      })
    ]

    const spans = extractActiveSongSpans(events)
    expect(spans).toEqual([{ startServiceUs: 15_000_000, endServiceUs: 25_000_000 }])
    expect(isSpanGuardedAsWorship(16_000_000, 24_000_000, spans)).toBe(true)
    expect(isSpanGuardedAsWorship(26_000_000, 29_000_000, spans)).toBe(false)

    const samples = Float32Array.from({ length: 16_000 * 30 }, () => 0.4)
    const masked = maskWorshipAudio(samples, 16_000, 0, spans)
    expect(masked[16_000 * 5]).toBeCloseTo(0.4, 5)
    expect(masked[16_000 * 18]).toBe(0)
    expect(masked[16_000 * 28]).toBeCloseTo(0.4, 5)
  })

  it('computes L2-normalized centroids, persists atomically, matches across runs, and purges', () => {
    const centroid = computeNormalizedCentroid([
      new Float32Array([3, 4, 0]),
      new Float32Array([3, 4, 0])
    ])
    expect(centroid).not.toBeNull()
    expect(centroid![0]).toBeCloseTo(0.6, 5)
    expect(centroid![1]).toBeCloseTo(0.8, 5)
    expect(cosineSimilarity(centroid!, [0.6, 0.8, 0])).toBeCloseTo(1, 5)
    expect(computeNormalizedCentroid([])).toBeNull()

    const centroids: ClusterCentroidEntry[] = [
      { clusterLabel: 'speaker_1', dimension: 3, vector: [1, 0, 0], segmentCount: 2 },
      { clusterLabel: 'speaker_2', dimension: 3, vector: [0, 1, 0], segmentCount: 1 }
    ]
    saveRunClusterCentroids(
      {
        version: 1,
        diarizationRunId: 'diar-run-1',
        serviceRunId: 'svc-run-1',
        updatedAt: '2026-12-01T10:00:00Z',
        clusters: centroids
      },
      tmpDir
    )

    const loaded = loadRunClusterCentroids('diar-run-1', tmpDir)
    expect(loaded?.clusters).toHaveLength(2)
    expect(matchCentroidAgainstStored([0.98, 0.19, 0], loaded!.clusters, 0.7)).toMatchObject({
      clusterLabel: 'speaker_1'
    })
    expect(matchCentroidAgainstStored([0, 0, 1], loaded!.clusters, 0.7)).toBeNull()

    expect(purgeRunClusterCentroids('diar-run-1', tmpDir)).toBe(true)
    expect(loadRunClusterCentroids('diar-run-1', tmpDir)).toBeNull()
  })

  it('parses stereo 48kHz PCM16 WAV into 16kHz mono Float32Array', () => {
    const wavPath = path.join(tmpDir, 'service.wav')
    writePcm16Wav(wavPath, 48_000, 2, 1)
    const decoded = readWavMono16k(wavPath)
    expect(decoded).not.toBeNull()
    expect(decoded!.sampleRate).toBe(16_000)
    expect(decoded!.samples.length).toBe(16_000)
    expect(readWavMono16k(path.join(tmpDir, 'missing.wav'))).toBeNull()
  })

  it('separates shared-mic speakers, re-associates returning speaker, guards choir, and emits centroids', async () => {
    const wavPath = path.join(tmpDir, 'service-30s.wav')
    writePcm16Wav(wavPath, 16_000, 1, 30)

    const worshipSpans = [{ startServiceUs: 15_000_000, endServiceUs: 25_000_000 }]
    const observedProcessSamples: Float32Array[] = []
    const vectorByDuration = new Map<number, number[]>()
    vectorByDuration.set(0, [1, 0, 0])

    let lastWaveLen = 0
    const fakeSherpa = {
      OfflineSpeakerDiarization: jest.fn(() => ({
        process: (samples: Float32Array) => {
          observedProcessSamples.push(samples)
          return [
            { start: 0.2, end: 4.8, speaker: 0 }, // prayer leader
            { start: 5.2, end: 9.8, speaker: 1 }, // testimony member
            { start: 10.2, end: 14.8, speaker: 2 }, // choir introducer (or announcements)
            { start: 16.0, end: 24.0, speaker: 99 }, // inside choir span (filtered)
            { start: 25.2, end: 29.8, speaker: 0 } // prayer leader returns
          ]
        }
      })),
      SpeakerEmbeddingExtractor: jest.fn(() => ({
        createStream: () => ({
          acceptWaveform: ({ samples }: { samples: Float32Array }) => {
            lastWaveLen = samples.length
          },
          inputFinished: () => undefined
        }),
        isReady: () => lastWaveLen > 0,
        compute: () => new Float32Array([0.6, 0.8, 0])
      }))
    }

    let capturedCentroids: readonly ClusterCentroidEntry[] = []
    const adapter = createSherpaSpeakerDiarizationAdapter({
      modelPaths: { segmentationModel: 'seg.onnx', embeddingModel: 'emb.onnx' },
      sherpaModule: fakeSherpa,
      recordingsDir: tmpDir,
      worshipSpans,
      onCentroidsComputed: (entries) => {
        capturedCentroids = entries
      }
    })

    const input: DiarizationAdapterInput = {
      serviceRunId: 'run-1',
      recording: {
        recordingId: 'rec-1',
        fileName: 'service-30s.wav',
        serviceRunId: 'run-1',
        sampleRate: 16_000,
        channelCount: 1,
        sampleCount: 16_000 * 30,
        finalizedAt: '2026-12-01T10:30:00Z',
        serviceTimeOriginUs: 0
      },
      transcriptSegments: [
        {
          id: 't1',
          sequence: 1,
          text: 'Let us pray',
          contentHash: 'h1',
          startServiceUs: 500_000,
          endServiceUs: 4_500_000
        },
        {
          id: 't2',
          sequence: 2,
          text: 'My testimony',
          contentHash: 'h2',
          startServiceUs: 5_500_000,
          endServiceUs: 9_500_000
        },
        {
          id: 't3',
          sequence: 3,
          text: 'Welcome everyone',
          contentHash: 'h3',
          startServiceUs: 10_500_000,
          endServiceUs: 14_500_000
        },
        {
          id: 't4',
          sequence: 4,
          text: 'Amazing grace',
          contentHash: 'h4',
          startServiceUs: 16_000_000,
          endServiceUs: 24_000_000
        },
        {
          id: 't5',
          sequence: 5,
          text: 'Closing prayer',
          contentHash: 'h5',
          startServiceUs: 25_500_000,
          endServiceUs: 29_500_000
        }
      ]
    }

    const out = await adapter.run(input)

    // Choir audio frames are zeroed out before diarization processes the buffer
    expect(observedProcessSamples[0]![16_000 * 18 + 18]).toBe(0)
    expect(Math.abs(observedProcessSamples[0]![16_000 * 2 + 18]!)).toBeGreaterThan(0.1)

    // 3 speech clusters + 1 guarded worship cluster; no speaker #99 cluster leaked
    expect(out.clusters.map((c) => c.label)).toEqual([
      'speaker_1',
      'speaker_2',
      'speaker_3',
      WORSHIP_CLUSTER_LABEL
    ])
    // Speaker 1 returns on turn 5 under the same cluster as turn 1
    expect(out.turns[0]!.speakerClusterIndex).toBe(0)
    expect(out.turns[1]!.speakerClusterIndex).toBe(1)
    expect(out.turns[2]!.speakerClusterIndex).toBe(2)
    expect(out.turns[3]!.speakerClusterIndex).toBe(3)
    expect(out.turns[3]!.notes).toBe(WORSHIP_GUARD_NOTE)
    expect(out.turns[4]!.speakerClusterIndex).toBe(0)

    // Centroids computed only for the 3 speech speakers (not worship)
    expect(capturedCentroids.map((c) => c.clusterLabel)).toEqual([
      'speaker_1',
      'speaker_2',
      'speaker_3'
    ])
    expect(capturedCentroids[0]!.segmentCount).toBe(2)
  })

  it('falls back cleanly to manualBaselineAdapter when models are absent or native decode fails', async () => {
    const input: DiarizationAdapterInput = {
      serviceRunId: 'run-fallback',
      recording: {
        recordingId: 'rec-f',
        fileName: 'missing.wav',
        serviceRunId: 'run-fallback',
        sampleRate: 16_000,
        channelCount: 1,
        sampleCount: 32_000,
        finalizedAt: '2026-12-01T10:30:00Z'
      },
      transcriptSegments: [
        {
          id: 's1',
          sequence: 1,
          text: 'hello',
          contentHash: 'h',
          startServiceUs: 0,
          endServiceUs: 1_000_000
        }
      ]
    }

    const noModelAdapter = createSherpaSpeakerDiarizationAdapter({ modelPaths: null })
    const noModelOut = await noModelAdapter.run(input)
    expect(noModelOut.clusters).toEqual([{ label: 'unknown', anonymous: true, sourceTurnCount: 0 }])

    const wavPath = path.join(tmpDir, 'missing.wav')
    writePcm16Wav(wavPath, 16_000, 1, 2)
    const failingAdapter = createSherpaSpeakerDiarizationAdapter({
      modelPaths: { segmentationModel: 'seg.onnx', embeddingModel: 'emb.onnx' },
      recordingsDir: tmpDir,
      sherpaModule: {
        OfflineSpeakerDiarization: jest.fn(() => {
          throw new Error('native load failure')
        })
      }
    })
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const failedOut = await failingAdapter.run(input)
      expect(failedOut.clusters).toEqual([
        { label: 'unknown', anonymous: true, sourceTurnCount: 0 }
      ])
      expect(warnSpy).toHaveBeenCalled()
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('closes lyric spans on SONG_ENDED/agenda switch, skips missing timeline resource endUs, merges duplicate spans, and honors inPlace masking', () => {
    const events: ServiceEvent[] = [
      makeEvent({
        id: 'ev-lyric-start',
        sequence: 1,
        eventType: 'LYRIC_TRACKER_STATE_CHANGED',
        startMs: 10_000,
        payload: {
          payloadVersion: 1,
          mode: 'tracking',
          policyVersion: 1,
          sourceEventIds: []
        }
      }),
      makeEvent({
        id: 'ev-song-end',
        sequence: 2,
        eventType: 'SONG_ENDED',
        startMs: 15_000,
        payload: { payloadVersion: 1, songId: 's-1', title: 'Opening Song' }
      }),
      makeEvent({
        id: 'ev-lyric-2',
        sequence: 3,
        eventType: 'LYRIC_TRACKER_STATE_CHANGED',
        startMs: 20_000,
        payload: {
          payloadVersion: 1,
          mode: 'tracking',
          policyVersion: 1,
          sourceEventIds: []
        }
      }),
      makeEvent({
        id: 'ev-agenda-sermon',
        sequence: 4,
        eventType: 'AGENDA_ITEM_DISPLAYED',
        startMs: 25_000,
        payload: { payloadVersion: 1, itemId: 'sermon', itemType: 'scripture', title: 'Sermon' }
      })
    ]

    const spans = extractActiveSongSpans(events, [
      {
        startServiceUs: 30_000_000,
        endServiceUs: 900_000_000,
        linkedResources: [
          { kind: 'song', startServiceUs: 30_000_000 }, // missing endServiceUs must NOT expand to 900s
          { kind: 'song', startServiceUs: 40_000_000, endServiceUs: 45_000_000 }
        ]
      }
    ])
    expect(spans).toEqual([
      { startServiceUs: 10_000_000, endServiceUs: 15_000_000 },
      { startServiceUs: 20_000_000, endServiceUs: 25_000_000 },
      { startServiceUs: 40_000_000, endServiceUs: 45_000_000 }
    ])

    // Overlapping duplicate spans covering 20% of a 10s turn must NOT sum to >= 50%.
    const overlapping = [
      { startServiceUs: 0, endServiceUs: 2_000_000 },
      { startServiceUs: 0, endServiceUs: 2_000_000 },
      { startServiceUs: 0, endServiceUs: 2_000_000 }
    ]
    expect(isSpanGuardedAsWorship(0, 10_000_000, overlapping, 0.5)).toBe(false)

    // inPlace=false preserves caller buffer; inPlace=true mutates directly.
    const original = Float32Array.from({ length: 16_000 * 2 }, () => 0.5)
    const cloned = maskWorshipAudio(original, 16_000, 0, [
      { startServiceUs: 0, endServiceUs: 1_000_000 }
    ])
    expect(cloned[100]).toBe(0)
    expect(original[100]).toBe(0.5)

    const mutated = maskWorshipAudio(
      original,
      16_000,
      0,
      [{ startServiceUs: 0, endServiceUs: 1_000_000 }],
      true
    )
    expect(mutated).toBe(original)
    expect(original[100]).toBe(0)
  })

  it('rejects non-PCM or missing-fmt WAVs and anti-aliases 48kHz decimation to 16kHz', () => {
    // IEEE float WAV (audioFormat=3) must return null.
    const floatWav = path.join(tmpDir, 'ieee-float.wav')
    writePcm16Wav(floatWav, 16_000, 1, 0.25)
    const raw = fs.readFileSync(floatWav)
    raw.writeUInt16LE(3, 20)
    fs.writeFileSync(floatWav, raw)
    expect(readWavMono16k(floatWav)).toBeNull()

    // Corrupt 0-channel header must return null rather than coercing to mono.
    const zeroChanWav = path.join(tmpDir, 'zero-chan.wav')
    writePcm16Wav(zeroChanWav, 16_000, 1, 0.25)
    const zeroChanRaw = fs.readFileSync(zeroChanWav)
    zeroChanRaw.writeUInt16LE(0, 22)
    fs.writeFileSync(zeroChanWav, zeroChanRaw)
    expect(readWavMono16k(zeroChanWav)).toBeNull()

    // Malformed RIFF without fmt chunk must return null.
    const noFmtWav = path.join(tmpDir, 'no-fmt.wav')
    const broken = Buffer.alloc(44)
    broken.write('RIFF', 0, 'ascii')
    broken.writeUInt32LE(36, 4)
    broken.write('WAVE', 8, 'ascii')
    broken.write('data', 12, 'ascii')
    broken.writeUInt32LE(16, 16)
    fs.writeFileSync(noFmtWav, broken)
    expect(readWavMono16k(noFmtWav)).toBeNull()

    // Anti-aliasing check: 15 kHz tone sampled at 48 kHz should be strongly attenuated (< 0.05 RMS)
    // vs ~0.18 RMS for a 220 Hz tone passed through the 7.2 kHz Butterworth low-pass.
    const frames48k = 48_000
    const writeTone48k = (dest: string, freqHz: number): void => {
      const dataBytes = frames48k * 2
      const buf = Buffer.alloc(44 + dataBytes)
      buf.write('RIFF', 0, 'ascii')
      buf.writeUInt32LE(36 + dataBytes, 4)
      buf.write('WAVE', 8, 'ascii')
      buf.write('fmt ', 12, 'ascii')
      buf.writeUInt32LE(16, 16)
      buf.writeUInt16LE(1, 20)
      buf.writeUInt16LE(1, 22)
      buf.writeUInt32LE(48_000, 24)
      buf.writeUInt32LE(48_000 * 2, 28)
      buf.writeUInt16LE(2, 32)
      buf.writeUInt16LE(16, 34)
      buf.write('data', 36, 'ascii')
      buf.writeUInt32LE(dataBytes, 40)
      for (let i = 0; i < frames48k; i += 1) {
        const s = Math.round(0.3 * 32767 * Math.sin((2 * Math.PI * freqHz * i) / 48_000))
        buf.writeInt16LE(s, 44 + i * 2)
      }
      fs.writeFileSync(dest, buf)
    }
    const lowTonePath = path.join(tmpDir, 'low.wav')
    const highTonePath = path.join(tmpDir, 'high.wav')
    writeTone48k(lowTonePath, 220)
    writeTone48k(highTonePath, 15_000)
    const lowDec = readWavMono16k(lowTonePath)!
    const highDec = readWavMono16k(highTonePath)!
    const rms = (arr: Float32Array): number => {
      let s = 0
      for (let i = 200; i < arr.length; i += 1) s += arr[i]! * arr[i]!
      return Math.sqrt(s / (arr.length - 200))
    }
    expect(rms(lowDec.samples)).toBeGreaterThan(0.15)
    expect(rms(highDec.samples)).toBeLessThan(0.05)
  })

  it('prunes zero-turn clusters, remaps centroids, passes enableExternalBuffer=false, and computes raw+worship gapAfterUs', async () => {
    const wavPath = path.join(tmpDir, 'prune.wav')
    writePcm16Wav(wavPath, 16_000, 1, 15)

    const computeCalls: Array<boolean | undefined> = []
    const fakeSherpa = {
      OfflineSpeakerDiarization: jest.fn(() => ({
        process: () => [
          { start: 0.1, end: 1.5, speaker: 0 }, // has zero matching transcript segments -> pruned
          { start: 2.0, end: 5.0, speaker: 1 }
        ]
      })),
      SpeakerEmbeddingExtractor: jest.fn(() => ({
        createStream: () => ({
          acceptWaveform: () => undefined,
          inputFinished: () => undefined
        }),
        isReady: () => true,
        compute: (_stream: unknown, enableExternalBuffer?: boolean) => {
          computeCalls.push(enableExternalBuffer)
          return new Float32Array([0, 1, 0])
        }
      }))
    }

    let centroids: readonly ClusterCentroidEntry[] = []
    const adapter = createSherpaSpeakerDiarizationAdapter({
      modelPaths: { segmentationModel: 'seg.onnx', embeddingModel: 'emb.onnx' },
      sherpaModule: fakeSherpa,
      recordingsDir: tmpDir,
      onCentroidsComputed: (entries) => {
        centroids = entries
      }
    })

    const out = await adapter.run({
      serviceRunId: 'run-prune',
      recording: {
        recordingId: 'rec-prune',
        fileName: 'prune.wav',
        serviceRunId: 'run-prune',
        sampleRate: 16_000,
        channelCount: 1,
        sampleCount: 16_000 * 15,
        finalizedAt: '2026-12-01T10:00:00Z'
      },
      transcriptSegments: [
        {
          id: 't1',
          sequence: 1,
          text: 'Sermon text',
          contentHash: 'h1',
          startServiceUs: 2_200_000,
          endServiceUs: 4_800_000
        }
      ]
    })

    expect(out.clusters).toEqual([{ label: 'speaker_1', anonymous: true, sourceTurnCount: 1 }])
    expect(out.turns[0]!.speakerClusterIndex).toBe(0)
    expect(centroids.map((c) => c.clusterLabel)).toEqual(['speaker_1'])
    expect(computeCalls.length).toBeGreaterThan(0)
    expect(computeCalls.every((flag) => flag === false)).toBe(true)

    // Without transcript segments, raw + worship turns sort together and compute gapAfterUs.
    const noTxAdapter = createSherpaSpeakerDiarizationAdapter({
      modelPaths: { segmentationModel: 'seg.onnx', embeddingModel: 'emb.onnx' },
      sherpaModule: {
        OfflineSpeakerDiarization: jest.fn(() => ({
          process: () => [
            { start: 0, end: 2, speaker: 0 },
            { start: 8, end: 10, speaker: 0 }
          ]
        }))
      },
      recordingsDir: tmpDir,
      worshipSpans: [{ startServiceUs: 3_000_000, endServiceUs: 6_000_000 }]
    })
    const noTxOut = await noTxAdapter.run({
      serviceRunId: 'run-notx',
      recording: {
        recordingId: 'rec-notx',
        fileName: 'prune.wav',
        serviceRunId: 'run-notx',
        sampleRate: 16_000,
        channelCount: 1,
        sampleCount: 16_000 * 15,
        finalizedAt: '2026-12-01T10:00:00Z'
      },
      transcriptSegments: []
    })
    expect(noTxOut.turns.map((t) => [t.startServiceUs, t.endServiceUs, t.gapAfterUs])).toEqual([
      [0, 2_000_000, 1_000_000],
      [3_000_000, 6_000_000, 2_000_000],
      [8_000_000, 10_000_000, null]
    ])
  })

  it('routes through utility process fork, kills child on abort, and falls back on worker exit', async () => {
    const baseInput: DiarizationAdapterInput = {
      serviceRunId: 'run-util',
      recording: {
        recordingId: 'rec-u',
        fileName: 'service.wav',
        serviceRunId: 'run-util',
        sampleRate: 16_000,
        channelCount: 1,
        sampleCount: 16_000,
        finalizedAt: '2026-12-01T10:00:00Z'
      },
      transcriptSegments: [
        {
          id: 'seg-1',
          sequence: 1,
          text: 'Hello church',
          contentHash: 'h',
          startServiceUs: 0,
          endServiceUs: 1_000_000
        }
      ],
      yieldIfBusy: async () => undefined
    }

    const listeners = new Map<string, Array<(arg: unknown) => void>>()
    const sentMessages: unknown[] = []
    let killed = false
    const mockFork = jest.fn(() => ({
      postMessage: (msg: unknown) => {
        sentMessages.push(msg)
        if ((msg as { type?: string }).type === 'run') {
          const reqId = (msg as { requestId: string }).requestId
          setImmediate(() => {
            for (const cb of listeners.get('message') ?? []) {
              cb({
                data: {
                  type: 'result',
                  requestId: reqId,
                  usedFallback: false,
                  centroids: [
                    { clusterLabel: 'speaker_1', dimension: 2, vector: [1, 0], segmentCount: 1 }
                  ],
                  output: {
                    clusters: [{ label: 'speaker_1', anonymous: true, sourceTurnCount: 1 }],
                    turns: [
                      {
                        speakerClusterIndex: 0,
                        source: 'auto',
                        transcriptSegmentIds: ['seg-1'],
                        startServiceUs: 0,
                        endServiceUs: 1_000_000,
                        overlap: false,
                        gapAfterUs: null,
                        confidence: 1,
                        notes: null
                      }
                    ]
                  }
                }
              })
            }
          })
        }
      },
      on: (event: string, listener: (arg: unknown) => void) => {
        const list = listeners.get(event) ?? []
        list.push(listener)
        listeners.set(event, list)
      },
      kill: () => {
        killed = true
      }
    }))

    let centroids: readonly ClusterCentroidEntry[] = []
    let fallbackFlag: boolean | null = null
    const adapter = createSherpaSpeakerDiarizationAdapter({
      modelPaths: { segmentationModel: 'seg.onnx', embeddingModel: 'emb.onnx' },
      recordingsDir: tmpDir,
      fork: mockFork,
      utilityModulePath: '/fake/diarizationUtility.js',
      onCentroidsComputed: (entries) => {
        centroids = entries
      },
      onRunResult: ({ usedFallback }) => {
        fallbackFlag = usedFallback
      }
    })

    const out = await adapter.run(baseInput)
    expect(mockFork).toHaveBeenCalledWith('/fake/diarizationUtility.js')
    expect((sentMessages[0] as { input: Record<string, unknown> }).input).not.toHaveProperty(
      'yieldIfBusy'
    )
    expect(out.clusters[0]!.label).toBe('speaker_1')
    expect(centroids).toHaveLength(1)
    expect(fallbackFlag).toBe(false)
    expect(killed).toBe(true)

    // Abort in-flight utility worker -> kills child and throws AbortError without fallback.
    const controller = new AbortController()
    let abortKilled = false
    const hangFork = jest.fn(() => ({
      postMessage: () => {
        setImmediate(() => controller.abort())
      },
      on: () => undefined,
      kill: () => {
        abortKilled = true
      }
    }))
    const abortAdapter = createSherpaSpeakerDiarizationAdapter({
      modelPaths: { segmentationModel: 'seg.onnx', embeddingModel: 'emb.onnx' },
      recordingsDir: tmpDir,
      fork: hangFork
    })
    await expect(
      abortAdapter.run({ ...baseInput, signal: controller.signal })
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(abortKilled).toBe(true)

    // Non-abort worker crash -> falls back to baseline cleanly.
    const crashListeners = new Map<string, Array<(arg: unknown) => void>>()
    const crashFork = jest.fn(() => ({
      postMessage: (msg: unknown) => {
        if ((msg as { type?: string }).type === 'run') {
          setImmediate(() => {
            for (const cb of crashListeners.get('exit') ?? []) cb(1)
          })
        }
      },
      on: (event: string, listener: (arg: unknown) => void) => {
        const list = crashListeners.get(event) ?? []
        list.push(listener)
        crashListeners.set(event, list)
      },
      kill: () => undefined
    }))
    let crashFallback: boolean | null = null
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const crashOut = await createSherpaSpeakerDiarizationAdapter({
        modelPaths: { segmentationModel: 'seg.onnx', embeddingModel: 'emb.onnx' },
        recordingsDir: tmpDir,
        fork: crashFork,
        onRunResult: ({ usedFallback }) => {
          crashFallback = usedFallback
        }
      }).run(baseInput)
      expect(crashOut.clusters).toEqual([{ label: 'unknown', anonymous: true, sourceTurnCount: 0 }])
      expect(crashFallback).toBe(true)
    } finally {
      warnSpy.mockRestore()
    }
  })
})
