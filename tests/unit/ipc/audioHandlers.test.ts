import { ipcMain } from 'electron'
import { AUDIO_MAX_FRAME_SAMPLES, AUDIO_SAMPLE_RATE } from '../../../src/shared/audioCapture'
import { EnergyVad } from '../../../src/shared/energyVad'
import {
  getAudioCaptureGateway,
  resetAudioCaptureGateway
} from '../../../src/main/audio/audioCaptureGateway'
import {
  resetVadPipeline,
  setVadPipelineForTests,
  VadPipeline
} from '../../../src/main/audio/vadPipeline'
import {
  registerAudioHandlers,
  setAudioCaptureEnabledForPipeline,
  syncAudioCaptureEnabledFromSettings
} from '../../../src/main/ipc/handlers/audio'

let mockAudioCaptureEnabled: boolean | undefined = undefined

jest.mock('electron', () => ({
  ipcMain: {
    handle: jest.fn(),
    on: jest.fn()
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
    audioCaptureEnabled: mockAudioCaptureEnabled,
    audioVadEnabled: true,
    audioVadSensitivity: 0.5
  })
}))

type HandleFn = (...args: unknown[]) => Promise<unknown>
type OnFn = (event: unknown, payload: unknown) => void

function registeredOn(channel: string): OnFn {
  const call = (ipcMain.on as jest.Mock).mock.calls.find((entry) => entry[0] === channel)
  if (!call) throw new Error(`missing ${channel}`)
  return call[1] as OnFn
}

function registeredHandle(channel: string): HandleFn {
  const call = (ipcMain.handle as jest.Mock).mock.calls.find((entry) => entry[0] === channel)
  if (!call) throw new Error(`missing ${channel}`)
  return call[1] as HandleFn
}

function tone(ms: number, amplitude = 8000): Int16Array {
  const n = Math.round((ms / 1000) * AUDIO_SAMPLE_RATE)
  return Int16Array.from({ length: n }, () => amplitude)
}

function silence(ms: number): Int16Array {
  return new Int16Array(Math.round((ms / 1000) * AUDIO_SAMPLE_RATE))
}

describe('audio IPC handlers', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockAudioCaptureEnabled = undefined
    resetAudioCaptureGateway()
    resetVadPipeline()
    registerAudioHandlers()
  })

  afterEach(() => {
    resetAudioCaptureGateway()
    resetVadPipeline()
  })

  it('enqueues frames from the operator window and ignores invalid payloads', () => {
    const onFrame = registeredOn('audio:push-frame')
    const event = { sender: { id: 1 } }
    getAudioCaptureGateway().setConsumerPaused(true)

    onFrame(event, new Int16Array([1, 2, 3, 4]))
    expect(getAudioCaptureGateway().getStats().queueLength).toBe(4)

    onFrame(event, new Int16Array(AUDIO_MAX_FRAME_SAMPLES + 1))
    onFrame(event, new Uint8Array([1]))
    expect(getAudioCaptureGateway().getStats().queueLength).toBe(4)
  })

  it('pauses the consumer through invoke', async () => {
    const setPaused = registeredHandle('audio:set-consumer-paused')
    const stats = registeredHandle('audio:get-stats')
    const operator = { sender: { id: 1 } }

    const pauseResult = await setPaused(operator, true)
    expect(pauseResult).toEqual({ success: true })

    const statsResult = await stats(operator)
    expect(statsResult).toEqual({
      success: true,
      data: expect.objectContaining({ consumerPaused: true, queueLength: 0 })
    })
  })

  it('exposes VAD events on the diagnostics snapshot hook', async () => {
    const testVad = new VadPipeline({ detector: new EnergyVad() })
    testVad.configure({ enabled: true, sensitivity: 0.5, minSpeechMs: 80, minSilenceMs: 100 })
    setVadPipelineForTests(testVad)
    getAudioCaptureGateway().setConsumer(testVad.consumeFrame)

    const onFrame = registeredOn('audio:push-frame')
    const snapshot = registeredHandle('audio:get-vad-snapshot')
    const operator = { sender: { id: 1 } }

    onFrame(operator, tone(200))
    onFrame(operator, silence(300))

    const result = await snapshot(operator)
    expect(result).toEqual({
      success: true,
      data: expect.objectContaining({
        enabled: true,
        recentEvents: expect.arrayContaining([
          expect.objectContaining({ type: 'speechStart' }),
          expect.objectContaining({ type: 'speechEnd' })
        ])
      })
    })
  })

  it('resets the VAD session when the operator invokes reset', async () => {
    const onFrame = registeredOn('audio:push-frame')
    const snapshot = registeredHandle('audio:get-vad-snapshot')
    const resetVad = registeredHandle('audio:reset-vad-session')
    const operator = { sender: { id: 1 } }

    onFrame(operator, tone(200))
    expect(
      ((await snapshot(operator)) as { data: { audioTimeMs: number } }).data.audioTimeMs
    ).toBeGreaterThan(0)

    await expect(resetVad(operator)).resolves.toEqual({ success: true })
    const after = await snapshot(operator)
    expect(after).toEqual({
      success: true,
      data: expect.objectContaining({
        audioTimeMs: 0,
        inSpeech: false,
        recentEvents: []
      })
    })
  })

  it('rejects non-operator invoke and push-frame', async () => {
    const onFrame = registeredOn('audio:push-frame')
    const setPaused = registeredHandle('audio:set-consumer-paused')
    const stats = registeredHandle('audio:get-stats')
    const vadSnapshot = registeredHandle('audio:get-vad-snapshot')
    const resetVad = registeredHandle('audio:reset-vad-session')
    const outsider = { sender: { id: 99 } }
    getAudioCaptureGateway().setConsumerPaused(true)

    onFrame(outsider, new Int16Array([1, 2, 3, 4]))
    expect(getAudioCaptureGateway().getStats().queueLength).toBe(0)

    await expect(setPaused(outsider, true)).resolves.toEqual({
      success: false,
      error: { message: 'Unauthorized' }
    })
    await expect(stats(outsider)).resolves.toEqual({
      success: false,
      error: { message: 'Unauthorized' }
    })
    await expect(vadSnapshot(outsider)).resolves.toEqual({
      success: false,
      error: { message: 'Unauthorized' }
    })
    await expect(resetVad(outsider)).resolves.toEqual({
      success: false,
      error: { message: 'Unauthorized' }
    })
  })

  it('ignores audio:push-frame when audioCaptureEnabled is false and updates via syncAudioCaptureEnabledFromSettings', () => {
    const onFrame = registeredOn('audio:push-frame')
    const operator = { sender: { id: 1 } }
    getAudioCaptureGateway().setConsumerPaused(true)

    setAudioCaptureEnabledForPipeline(false)
    onFrame(operator, new Int16Array([1, 2, 3, 4]))
    expect(getAudioCaptureGateway().getStats().queueLength).toBe(0)

    mockAudioCaptureEnabled = true
    syncAudioCaptureEnabledFromSettings()
    onFrame(operator, new Int16Array([1, 2, 3, 4]))
    expect(getAudioCaptureGateway().getStats().queueLength).toBe(4)

    mockAudioCaptureEnabled = false
    syncAudioCaptureEnabledFromSettings()
    onFrame(operator, new Int16Array([5, 6, 7, 8]))
    expect(getAudioCaptureGateway().getStats().queueLength).toBe(4)
  })
})
