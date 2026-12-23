import { manualBaselineAdapter } from '../../../src/main/speakerDiarization/manualBaselineAdapter'
jest.mock('electron', () => ({ app: { getPath: () => os.tmpdir() } }))
jest.mock('../../../src/main/speakerDiarization/speakerPack', () => ({
  resolveVerifiedSpeakerPack: async () =>
    jest
      .requireActual('../../../src/main/speakerDiarization/sherpaSpeakerDiarizationAdapter')
      .resolveDiarizationModelPaths()
}))
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import * as serviceEventRepository from '../../../src/db/repositories/serviceEventRepository'
import { purgeServiceUnderstandingForRun } from '../../../src/db/repositories/serviceUnderstandingPurge'
import * as transcriptRepository from '../../../src/db/repositories/transcriptRepository'
import { setRecordingsDirForTests } from '../../../src/main/recording/recordingService'
import { resetArchiveLiveWorkloadProvider } from '../../../src/main/serviceArchive/liveWorkload'
import * as clusterCentroidStore from '../../../src/main/speakerDiarization/clusterCentroidStore'
import {
  deleteDiarizationForRun,
  getCurrentDiarizationRun,
  regenerateDiarizationForRun,
  resetDiarizationHostForTests
} from '../../../src/main/speakerDiarization/speakerDiarizationHost'
import { SHERPA_DIARIZATION_CONFIG_VERSION } from '../../../src/main/speakerDiarization/sherpaSpeakerDiarizationAdapter'
import { createAudioTopology } from '../../../src/shared/audioTopology'
import {
  SERVICE_RECORDING_METADATA_VERSION,
  type ServiceRecordingMetadata
} from '../../../src/shared/serviceRecording'
import type { DiarizationAdapter } from '../../../src/shared/speakerDiarization'

jest.mock('../../../src/main/store', () => ({
  getAppSettings: () => ({
    speakerDetectionEnabled: true,
    transcriptRetentionMode: 'SAVE_LOCAL'
  })
}))

jest.mock(
  'sherpa-onnx-node',
  () => ({
    OfflineSpeakerDiarization: jest.fn(() => ({
      process: () => [{ start: 0.1, end: 2.5, speaker: 0 }]
    })),
    SpeakerEmbeddingExtractor: jest.fn(() => ({
      createStream: () => ({
        acceptWaveform: () => undefined,
        inputFinished: () => undefined
      }),
      isReady: () => true,
      compute: () => new Float32Array([0.6, 0.8, 0])
    }))
  }),
  { virtual: true }
)

function writeValidPcm16Wav(filePath: string, sampleRate: number, durationSec: number): void {
  const frames = Math.round(sampleRate * durationSec)
  const dataBytes = frames * 2
  const buf = Buffer.alloc(44 + dataBytes)
  buf.write('RIFF', 0, 'ascii')
  buf.writeUInt32LE(36 + dataBytes, 4)
  buf.write('WAVE', 8, 'ascii')
  buf.write('fmt ', 12, 'ascii')
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(sampleRate, 24)
  buf.writeUInt32LE(sampleRate * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36, 'ascii')
  buf.writeUInt32LE(dataBytes, 40)
  for (let i = 0; i < frames; i += 1) {
    const s = Math.round(0.2 * 32767 * Math.sin((2 * Math.PI * 220 * i) / sampleRate))
    buf.writeInt16LE(s, 44 + i * 2)
  }
  fs.writeFileSync(filePath, buf)
}

async function seedEndedRun(
  recordingsDir: string,
  serviceTitle = 'Sanctuary Service'
): Promise<string> {
  const run = await serviceEventRepository.startRun({
    title: serviceTitle,
    startSource: 'EXPLICIT'
  })
  const session = await transcriptRepository.openOrGetTranscriptSession({
    serviceRunId: run.id,
    providerId: 'local-moonshine',
    modelId: 'moonshine-tiny-en',
    backendId: 'moonshine-onnx',
    policyId: 'default-local',
    retentionMode: 'SAVE_LOCAL'
  })
  await transcriptRepository.appendCommittedSegment({
    sessionId: session!.id,
    serviceRunId: run.id,
    text: 'Opening prayer and scripture reading',
    startServiceUs: 0,
    endServiceUs: 4_000_000,
    hypothesisWindowStartMs: 0,
    hypothesisWindowEndMs: 4000
  })
  await serviceEventRepository.endRun(run.id)

  const recordingId = `rec-${run.id}`
  const topology = createAudioTopology({
    channelCount: 1,
    provenance: 'CAPTURE_DEVICE',
    idPrefix: 'device:mic-1',
    layout: 'mono',
    sampleRate: 48_000,
    sampleFormat: 'f32'
  })
  const meta: ServiceRecordingMetadata = {
    version: SERVICE_RECORDING_METADATA_VERSION,
    recordingId,
    serviceRunId: run.id,
    fileName: `${recordingId}.wav`,
    topology,
    deviceId: 'mic-1',
    sampleRate: 48_000,
    channelCount: 1,
    sampleFormat: 'pcm_s16le',
    sampleCount: 48_000 * 5,
    serviceTimeOriginUs: 0,
    clockMappingSegmentIds: [],
    discontinuities: [],
    createdAt: new Date().toISOString(),
    finalizedAt: new Date().toISOString(),
    byteLength: 48_000 * 5 * 2
  }
  fs.writeFileSync(path.join(recordingsDir, `${recordingId}.json`), JSON.stringify(meta), 'utf8')
  fs.writeFileSync(path.join(recordingsDir, `${recordingId}.wav`), Buffer.alloc(0))
  return run.id
}

describe('AI-08 speakerDiarizationHost provenance & centroid purge paths', () => {
  let recordingsDir: string
  const createdRunIds: string[] = []

  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
    recordingsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'versai-ai08-host-'))
    setRecordingsDirForTests(recordingsDir)
    resetDiarizationHostForTests()
    resetArchiveLiveWorkloadProvider()
  })

  afterEach(() => {
    for (const id of createdRunIds.splice(0)) {
      clusterCentroidStore.purgeRunClusterCentroids(id)
    }
    resetDiarizationHostForTests()
    resetArchiveLiveWorkloadProvider()
    setRecordingsDirForTests(null)
    fs.rmSync(recordingsDir, { recursive: true, force: true })
    closeActiveTestDatabase()
  })

  it('honors custom adapter profileId and assigns diarization-sherpa-v1 configVersion', async () => {
    const serviceRunId = await seedEndedRun(recordingsDir)
    const customAdapter: DiarizationAdapter = {
      profileId: 'real_model_shipped',
      run: async (input) => ({
        clusters: [{ label: 'speaker_1', anonymous: true, sourceTurnCount: 1 }],
        turns: input.transcriptSegments.map((s) => ({
          speakerClusterIndex: 0,
          source: 'auto',
          transcriptSegmentIds: [s.id],
          startServiceUs: s.startServiceUs,
          endServiceUs: s.endServiceUs,
          overlap: false,
          gapAfterUs: null,
          confidence: 0.9,
          notes: null
        }))
      })
    }

    const outcome = await regenerateDiarizationForRun(serviceRunId, { adapter: customAdapter })
    expect(outcome.status).toBe('ok')
    expect(outcome.run?.profileId).toBe('real_model_shipped')
    expect(outcome.run?.configVersion).toBe(SHERPA_DIARIZATION_CONFIG_VERSION)
  })

  it('updates run profileId/configVersion to manual_baseline when local Sherpa falls back', async () => {
    const serviceRunId = await seedEndedRun(recordingsDir)

    const fakeResources = fs.mkdtempSync(path.join(os.tmpdir(), 'versai-ai08-models-'))
    const segDir = path.join(
      fakeResources,
      'models',
      'diarization',
      'sherpa-onnx-reverb-diarization-v1'
    )
    fs.mkdirSync(segDir, { recursive: true })
    fs.writeFileSync(path.join(segDir, 'model.onnx'), 'stub')
    fs.writeFileSync(
      path.join(
        fakeResources,
        'models',
        'diarization',
        '3dspeaker_speech_eres2net_base_sv_zh-cn_3dspeaker_16k.onnx'
      ),
      'stub'
    )

    const prevDescriptor = Object.getOwnPropertyDescriptor(process, 'resourcesPath')
    Object.defineProperty(process, 'resourcesPath', {
      value: fakeResources,
      configurable: true
    })

    try {
      // Seeded WAV is empty 0-byte file, so Sherpa falls back to manualBaselineAdapter.
      const outcome = await regenerateDiarizationForRun(serviceRunId)
      expect(outcome.status).toBe('ok')
      expect(outcome.run?.status).toBe('COMPLETE')
      expect(outcome.run?.profileId).toBe('manual_baseline')
      expect(outcome.run?.configVersion).toBe('diarization-manual-baseline-v1')
    } finally {
      if (prevDescriptor) {
        Object.defineProperty(process, 'resourcesPath', prevDescriptor)
      } else {
        delete (process as { resourcesPath?: string }).resourcesPath
      }
      fs.rmSync(fakeResources, { recursive: true, force: true })
    }
  })

  it('purges cluster centroid files via deleteDiarizationForRun, purgeServiceUnderstandingForRun, and discardRun', async () => {
    const runA = await seedEndedRun(recordingsDir, 'Purge Run A')
    const resA = await regenerateDiarizationForRun(runA, { adapter: manualBaselineAdapter })
    const diarIdA = resA.run!.id
    createdRunIds.push(diarIdA)
    clusterCentroidStore.saveRunClusterCentroids({
      version: 1,
      diarizationRunId: diarIdA,
      serviceRunId: runA,
      updatedAt: new Date().toISOString(),
      clusters: [{ clusterLabel: 'speaker_1', dimension: 2, vector: [1, 0], segmentCount: 1 }]
    })
    expect(clusterCentroidStore.loadRunClusterCentroids(diarIdA)).not.toBeNull()
    await deleteDiarizationForRun(runA)
    expect(clusterCentroidStore.loadRunClusterCentroids(diarIdA)).toBeNull()
    expect(await getCurrentDiarizationRun(runA)).toBeNull()

    const runB = await seedEndedRun(recordingsDir, 'Purge Run B')
    const resB = await regenerateDiarizationForRun(runB, { adapter: manualBaselineAdapter })
    const diarIdB = resB.run!.id
    createdRunIds.push(diarIdB)
    clusterCentroidStore.saveRunClusterCentroids({
      version: 1,
      diarizationRunId: diarIdB,
      serviceRunId: runB,
      updatedAt: new Date().toISOString(),
      clusters: [{ clusterLabel: 'speaker_1', dimension: 2, vector: [0, 1], segmentCount: 1 }]
    })
    expect(clusterCentroidStore.loadRunClusterCentroids(diarIdB)).not.toBeNull()
    await purgeServiceUnderstandingForRun(runB)
    expect(clusterCentroidStore.loadRunClusterCentroids(diarIdB)).toBeNull()

    // Active (non-ended) run discarded directly cascades DB rows + deletes centroid file.
    const activeRun = await serviceEventRepository.startRun({
      title: 'Interrupted Discard Run',
      startSource: 'EXPLICIT'
    })
    const activeDiarId = 'diar-discard-1'
    createdRunIds.push(activeDiarId)
    const diarRepo = await import('../../../src/db/repositories/diarizationRepository')
    const created = await diarRepo.startDiarizationRun({
      serviceRunId: activeRun.id,
      recordingId: 'rec-active',
      profileId: 'real_model_shipped',
      configVersion: SHERPA_DIARIZATION_CONFIG_VERSION,
      analysisRunId: null,
      sourceHashes: {}
    })
    createdRunIds.push(created.id)
    await diarRepo.completeDiarizationRun(created.id, { status: 'COMPLETE' })
    clusterCentroidStore.saveRunClusterCentroids({
      version: 1,
      diarizationRunId: created.id,
      serviceRunId: activeRun.id,
      updatedAt: new Date().toISOString(),
      clusters: [{ clusterLabel: 'speaker_1', dimension: 2, vector: [1, 0], segmentCount: 1 }]
    })
    expect(clusterCentroidStore.loadRunClusterCentroids(created.id)).not.toBeNull()
    await serviceEventRepository.discardRun(activeRun.id)
    expect(clusterCentroidStore.loadRunClusterCentroids(created.id)).toBeNull()
  })

  it('does not write voiceprints when detecting speakers', async () => {
    const serviceRunId = await seedEndedRun(recordingsDir, 'Centroid Error Resilience')
    writeValidPcm16Wav(path.join(recordingsDir, `rec-${serviceRunId}.wav`), 16_000, 3)

    const fakeResources = fs.mkdtempSync(path.join(os.tmpdir(), 'versai-ai08-models2-'))
    const segDir = path.join(
      fakeResources,
      'models',
      'diarization',
      'sherpa-onnx-reverb-diarization-v1'
    )
    fs.mkdirSync(segDir, { recursive: true })
    fs.writeFileSync(path.join(segDir, 'model.onnx'), 'stub')
    fs.writeFileSync(
      path.join(
        fakeResources,
        'models',
        'diarization',
        '3dspeaker_speech_eres2net_base_sv_zh-cn_3dspeaker_16k.onnx'
      ),
      'stub'
    )

    const prevDescriptor = Object.getOwnPropertyDescriptor(process, 'resourcesPath')
    Object.defineProperty(process, 'resourcesPath', {
      value: fakeResources,
      configurable: true
    })

    const origWrite = fs.writeFileSync
    const writeSpy = jest.spyOn(fs, 'writeFileSync').mockImplementation((file, data, options) => {
      if (String(file).includes('versai-diarization-centroids')) {
        throw new Error('ENOSPC: disk full')
      }
      return origWrite(file, data, options as fs.WriteFileOptions)
    })
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined)

    try {
      const outcome = await regenerateDiarizationForRun(serviceRunId)
      expect(outcome.status).toBe('ok')
      expect(outcome.run?.status).toBe('COMPLETE')
      expect(outcome.run?.profileId).toBe('real_model_shipped')
      expect(outcome.run?.configVersion).toBe(SHERPA_DIARIZATION_CONFIG_VERSION)
      expect(writeSpy.mock.calls.some(([file]) => String(file).includes('centroids'))).toBe(false)
      expect(clusterCentroidStore.loadRunClusterCentroids(outcome.run!.id)).toBeNull()
    } finally {
      writeSpy.mockRestore()
      warnSpy.mockRestore()
      if (prevDescriptor) {
        Object.defineProperty(process, 'resourcesPath', prevDescriptor)
      } else {
        delete (process as { resourcesPath?: string }).resourcesPath
      }
      fs.rmSync(fakeResources, { recursive: true, force: true })
    }
  })
})
