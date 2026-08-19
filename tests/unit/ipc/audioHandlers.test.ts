import { ipcMain } from 'electron'
import { AUDIO_MAX_FRAME_SAMPLES } from '../../../src/shared/audioCapture'
import {
  getAudioCaptureGateway,
  resetAudioCaptureGateway
} from '../../../src/main/audio/audioCaptureGateway'
import { registerAudioHandlers } from '../../../src/main/ipc/handlers/audio'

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

describe('audio IPC handlers', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    resetAudioCaptureGateway()
    registerAudioHandlers()
  })

  afterEach(() => {
    resetAudioCaptureGateway()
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

  it('rejects non-operator invoke and push-frame', async () => {
    const onFrame = registeredOn('audio:push-frame')
    const setPaused = registeredHandle('audio:set-consumer-paused')
    const stats = registeredHandle('audio:get-stats')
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
  })
})
