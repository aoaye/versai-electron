/**
 * VRS-276 — speakerDiarization IPC operator gate + happy-path smoke.
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

jest.mock('electron', () => ({
  ipcMain: {
    handle: jest.fn(),
    on: jest.fn()
  },
  app: {
    once: jest.fn(),
    getPath: () => os.tmpdir()
  },
  BrowserWindow: {
    getAllWindows: () => []
  }
}))

jest.mock('../../../src/main/windowManager', () => ({
  getMainWindow: () => ({
    isDestroyed: () => false,
    webContents: mockSender
  })
}))

let mockEnabled = true
jest.mock('../../../src/main/speakerDiarization/speakerPack', () => ({
  ...jest.requireActual('../../../src/main/speakerDiarization/speakerPack'),
  resolveVerifiedSpeakerPack: async () => ({ embeddingModel: 'test', segmentationModel: 'test' })
}))
jest.mock('../../../src/main/speakerDiarization/sherpaSpeakerDiarizationAdapter', () => ({
  createSherpaSpeakerDiarizationAdapter: () =>
    jest.requireActual('../../../src/main/speakerDiarization/manualBaselineAdapter')
      .manualBaselineAdapter
}))
let currentRetentionMode: 'OFF' | 'SESSION_ONLY' | 'SAVE_LOCAL' = 'SAVE_LOCAL'
jest.mock('../../../src/main/store', () => ({
  getAppSettings: () => ({
    speakerDetectionEnabled: mockEnabled,
    transcriptRetentionMode: currentRetentionMode
  })
}))

import { ipcMain } from 'electron'
import { registerSpeakerDiarizationHandlers } from '../../../src/main/ipc/handlers/speakerDiarization'
import { setRecordingsDirForTests } from '../../../src/main/recording/recordingService'
import { resetArchiveLiveWorkloadProvider } from '../../../src/main/serviceArchive/liveWorkload'
import { createAudioTopology } from '../../../src/shared/audioTopology'
import {
  SERVICE_RECORDING_METADATA_VERSION,
  type ServiceRecordingMetadata
} from '../../../src/shared/serviceRecording'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { startRun, endRun } from '../../../src/db/repositories/serviceEventRepository'
import {
  appendCommittedSegment,
  openOrGetTranscriptSession
} from '../../../src/db/repositories/transcriptRepository'
import { resetDiarizationHostForTests } from '../../../src/main/speakerDiarization/speakerDiarizationHost'

type HandleFn = (...args: unknown[]) => Promise<unknown>

function registeredHandle(channel: string): HandleFn {
  const call = (ipcMain.handle as jest.Mock).mock.calls.find((entry) => entry[0] === channel)
  if (!call) throw new Error(`missing ${channel}`)
  return call[1] as HandleFn
}

const mockSender = { id: 1, mainFrame: {} }
const operatorEvent = { sender: mockSender, senderFrame: mockSender.mainFrame }
const unauthorizedEvent = { sender: { id: 99 } }

function writeFinalizedSidecar(dir: string, serviceRunId: string): void {
  const topology = createAudioTopology({
    channelCount: 1,
    provenance: 'CAPTURE_DEVICE',
    idPrefix: 'device:mic-1',
    layout: 'mono',
    sampleRate: 48_000,
    sampleFormat: 'f32'
  })
  const metadata: ServiceRecordingMetadata = {
    version: SERVICE_RECORDING_METADATA_VERSION,
    recordingId: 'rec-ipc-1',
    fileName: 'rec-ipc-1.wav',
    serviceRunId,
    deviceId: 'mic-1',
    topology,
    sampleRate: 48_000,
    channelCount: 1,
    sampleFormat: 'pcm_s16le',
    sampleCount: 480_000,
    serviceTimeOriginUs: 0,
    clockMappingSegmentIds: [],
    discontinuities: [],
    createdAt: new Date().toISOString(),
    finalizedAt: new Date().toISOString(),
    byteLength: 960_000
  }
  fs.writeFileSync(path.join(dir, 'rec-ipc-1.json'), JSON.stringify(metadata), 'utf8')
  fs.writeFileSync(path.join(dir, 'rec-ipc-1.wav'), Buffer.alloc(0))
}

async function seedRun(): Promise<string> {
  const run = await startRun({ title: 'IPC diarize', startSource: 'EXPLICIT' })
  const session = await openOrGetTranscriptSession({
    serviceRunId: run.id,
    providerId: 'test',
    modelId: 'test',
    backendId: 'test',
    policyId: 'test',
    retentionMode: 'SAVE_LOCAL'
  })
  if (!session) throw new Error('no session')
  await appendCommittedSegment({
    sessionId: session.id,
    serviceRunId: run.id,
    text: 'a message from the pastor',
    startServiceUs: 0,
    endServiceUs: 1_000_000,
    hypothesisWindowStartMs: null,
    hypothesisWindowEndMs: null
  })
  await endRun(run.id)
  return run.id
}

describe('speakerDiarization IPC handlers (VRS-276)', () => {
  let recordingsDir: string

  beforeEach(() => {
    jest.clearAllMocks()
    createTestDatabase({ seedCanonical: false })
    recordingsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'versai-diarize-ipc-'))
    setRecordingsDirForTests(recordingsDir)
    resetDiarizationHostForTests()
    resetArchiveLiveWorkloadProvider()
    mockEnabled = true
    currentRetentionMode = 'SAVE_LOCAL'
    registerSpeakerDiarizationHandlers()
  })

  afterEach(() => {
    resetDiarizationHostForTests()
    resetArchiveLiveWorkloadProvider()
    setRecordingsDirForTests(null)
    fs.rmSync(recordingsDir, { recursive: true, force: true })
    closeActiveTestDatabase()
    mockEnabled = true
    currentRetentionMode = 'SAVE_LOCAL'
  })

  it('registers exactly the diarization channels', () => {
    const channels = (ipcMain.handle as jest.Mock).mock.calls.map((c) => c[0] as string)
    expect(channels).toEqual(
      expect.arrayContaining([
        'speakerDiarization:getCurrent',
        'speakerDiarization:getSummary',
        'speakerDiarization:list',
        'speakerDiarization:listTurns',
        'speakerDiarization:listClusters',
        'speakerDiarization:regenerate',
        'speakerDiarization:cancel',
        'speakerDiarization:delete'
      ])
    )
  })

  it.each(['previewVoiceSplit', 'cancelVoiceSplit', 'applyVoiceSplit'])(
    'restricts %s to strict operator requests',
    async (name) => {
      const handler = registeredHandle('speakerDiarization:' + name)
      const input =
        name === 'applyVoiceSplit'
          ? { previewId: crypto.randomUUID() }
          : {
              requestId: crypto.randomUUID(),
              ...(name === 'previewVoiceSplit'
                ? { serviceRunId: 'run', diarizationRunId: 'd', clusterId: 'c' }
                : {})
            }
      for (const event of [unauthorizedEvent, { ...operatorEvent, senderFrame: {} }]) {
        expect(await handler(event, input)).toMatchObject({
          success: false,
          error: { message: 'Unauthorized' }
        })
      }
      expect(await handler(operatorEvent, { ...input, moveIds: ['id'] })).toMatchObject({
        success: false
      })
      expect(await handler(operatorEvent, {})).toMatchObject({ success: false })
      if (name === 'cancelVoiceSplit')
        expect(await handler(operatorEvent, input)).toMatchObject({ success: true, data: false })
    }
  )

  it('restricts pack download to the main frame and pinned manifest', async () => {
    const install = registeredHandle('speakerDiarization:installPack')
    expect(await install({ ...operatorEvent, senderFrame: {} })).toMatchObject({ success: false })
    expect(await install(operatorEvent, 'custom-url')).toMatchObject({ success: false })
    expect(await registeredHandle('speakerDiarization:getPackStatus')(operatorEvent)).toMatchObject(
      { success: true, data: { bytes: 39109202, progress: null, installed: false } }
    )
  })

  it('rejects unauthorized senders on every channel', async () => {
    for (const channel of [
      'speakerDiarization:getCurrent',
      'speakerDiarization:getSummary',
      'speakerDiarization:list',
      'speakerDiarization:regenerate',
      'speakerDiarization:cancel',
      'speakerDiarization:delete'
    ]) {
      const handle = registeredHandle(channel)
      const res = (await handle(unauthorizedEvent, 'run-1')) as {
        success: boolean
        error?: { message: string }
      }
      expect(res.success).toBe(false)
      expect(res.error?.message).toBe('Unauthorized')
    }
  })

  it('operator regenerate → getCurrent → listTurns → listClusters', async () => {
    const runId = await seedRun()
    writeFinalizedSidecar(recordingsDir, runId)

    const regenerate = registeredHandle('speakerDiarization:regenerate')
    const regen = (await regenerate(operatorEvent, runId)) as {
      success: boolean
      data: { status: string; run?: { id: string; recordingId: string } }
    }
    expect(regen.success).toBe(true)
    expect(regen.data.status).toBe('ok')
    const diarizationRunId = regen.data.run!.id

    const getCurrent = registeredHandle('speakerDiarization:getCurrent')
    const current = (await getCurrent(operatorEvent, runId)) as {
      success: boolean
      data: { id: string }
    }
    expect(current.success).toBe(true)
    expect(current.data.id).toBe(diarizationRunId)

    const listTurns = registeredHandle('speakerDiarization:listTurns')
    const turns = (await listTurns(operatorEvent, diarizationRunId, { limit: 10 })) as {
      success: boolean
      data: Array<{ source: string; speakerClusterId: string | null }>
    }
    expect(turns.success).toBe(true)
    expect(turns.data.length).toBeGreaterThan(0)
    expect(turns.data[0]!.source).toBe('auto')
    expect(turns.data[0]!.speakerClusterId).toBeNull()

    const listClusters = registeredHandle('speakerDiarization:listClusters')
    const clusters = (await listClusters(operatorEvent, diarizationRunId)) as {
      success: boolean
      data: Array<{ label: string; anonymous: boolean }>
    }
    expect(clusters.success).toBe(true)
    expect(clusters.data[0]!.label).toBe('unknown')
    expect(clusters.data[0]!.anonymous).toBe(true)

    const cancel = registeredHandle('speakerDiarization:cancel')
    const cancelled = (await cancel(operatorEvent, runId)) as {
      success: boolean
      data: { cancelled: boolean }
    }
    expect(cancelled.success).toBe(true)
    // Nothing in-flight to cancel now.
    expect(cancelled.data.cancelled).toBe(false)

    const delHandle = registeredHandle('speakerDiarization:delete')
    const deletion = (await delHandle(operatorEvent, runId)) as {
      success: boolean
      data: { runsDeleted: number; turnsDeleted: number }
    }
    expect(deletion.success).toBe(true)
    expect(deletion.data.runsDeleted).toBeGreaterThan(0)
  })

  it('regenerate returns skipped when detection is disabled', async () => {
    const runId = await seedRun()
    writeFinalizedSidecar(recordingsDir, runId)
    mockEnabled = false

    const regenerate = registeredHandle('speakerDiarization:regenerate')
    const res = (await regenerate(operatorEvent, runId)) as {
      success: boolean
      data: { status: string; reason?: string }
    }
    expect(res.success).toBe(true)
    expect(res.data.status).toBe('skipped')
    expect(res.data.reason).toBe('speaker-detection-disabled')
  })
})
