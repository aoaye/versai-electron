import { ipcMain } from 'electron'
import { registerRecordingHandlers } from '../../../src/main/ipc/handlers/recording'
import { createAudioTopology } from '../../../src/shared/audioTopology'
import {
  resetRecordingServiceForTests,
  setRecordingsDirForTests
} from '../../../src/main/recording/recordingService'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

jest.mock('electron', () => ({
  ipcMain: {
    handle: jest.fn(),
    on: jest.fn()
  },
  app: {
    getPath: () => os.tmpdir()
  },
  BrowserWindow: {
    getAllWindows: () => []
  }
}))

jest.mock('../../../src/main/windowManager', () => ({
  getMainWindow: () => ({
    isDestroyed: () => false,
    webContents: { id: 1 }
  })
}))

jest.mock('../../../src/main/store', () => ({
  getAppSettings: () => ({
    recordingRetentionDays: 30,
    recordingMaxGb: 10
  })
}))

type HandleFn = (...args: unknown[]) => Promise<unknown>

function registeredHandle(channel: string): HandleFn {
  const call = (ipcMain.handle as jest.Mock).mock.calls.find((entry) => entry[0] === channel)
  if (!call) throw new Error(`missing ${channel}`)
  return call[1] as HandleFn
}

describe('recording IPC handlers', () => {
  let dir: string

  beforeEach(() => {
    jest.clearAllMocks()
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'versai-rec-ipc-'))
    setRecordingsDirForTests(dir)
    resetRecordingServiceForTests()
    registerRecordingHandlers()
  })

  afterEach(() => {
    resetRecordingServiceForTests()
    setRecordingsDirForTests(null)
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('rejects unauthorized senders', async () => {
    const status = registeredHandle('recording:status')
    const result = await status({ sender: { id: 999 } })
    expect(result).toEqual({ success: false, error: { message: 'Unauthorized' } })
  })

  it('starts and stops a recording for the operator window (RECORDING fallback path mocked upstream)', async () => {
    const operator = { sender: { id: 1 } }
    const topology = createAudioTopology({
      channelCount: 1,
      provenance: 'CAPTURE_DEVICE',
      idPrefix: 'device:mic',
      layout: 'mono',
      sampleRate: 48_000
    })
    const start = registeredHandle('recording:start')
    const stop = registeredHandle('recording:stop')

    const started = (await start(operator, {
      serviceRunId: 'run-ipc',
      deviceId: 'mic',
      topology,
      sampleRate: 48_000,
      channelCount: 1,
      serviceTimeOriginUs: 0
    })) as { success: boolean; data: { active: boolean } }

    expect(started.success).toBe(true)
    expect(started.data.active).toBe(true)

    const stopped = (await stop(operator)) as {
      success: boolean
      data: { serviceRunId: string; finalizedAt: string | null }
    }
    expect(stopped.success).toBe(true)
    expect(stopped.data.serviceRunId).toBe('run-ipc')
    expect(stopped.data.finalizedAt).toBeTruthy()
  })

  it('rejects multi-device deviceId arrays via start validation', async () => {
    const operator = { sender: { id: 1 } }
    const topology = createAudioTopology({
      channelCount: 1,
      provenance: 'CAPTURE_DEVICE',
      idPrefix: 'device:x',
      layout: 'mono',
      sampleRate: 48_000
    })
    const start = registeredHandle('recording:start')
    // Zod schema expects a string deviceId — array fails schema before assertSingleRecordingDevice.
    const result = (await start(operator, {
      serviceRunId: 'run',
      deviceId: ['a', 'b'],
      topology,
      sampleRate: 48_000,
      channelCount: 1,
      serviceTimeOriginUs: 0
    })) as { success: boolean }
    expect(result.success).toBe(false)
  })
})
