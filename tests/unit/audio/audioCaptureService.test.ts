/**
 * @jest-environment jsdom
 */
import { audioCaptureService } from '../../../src/renderer/src/audio/audioCaptureService'

describe('AudioCaptureService', () => {
  const pushFrame = jest.fn()
  const resetVadSession = jest.fn().mockResolvedValue({ success: true })
  const stopTrack = jest.fn()
  const addModule = jest.fn().mockResolvedValue(undefined)
  const connect = jest.fn()
  const disconnect = jest.fn()
  let portHandler: ((event: MessageEvent) => void) | null = null

  function mockTrack(overrides: Record<string, unknown> = {}): {
    stop: jest.Mock
    readyState: string
    addEventListener: jest.Mock | ((event: string, handler: () => void) => void)
    removeEventListener: jest.Mock
    getSettings: () => { channelCount: number; sampleRate: number; deviceId: string }
    getCapabilities: () => { channelCount: { max: number; min: number } }
  } {
    return {
      stop: stopTrack,
      readyState: 'live',
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      getSettings: () => ({ channelCount: 1, sampleRate: 48_000, deviceId: 'mic-1' }),
      getCapabilities: () => ({ channelCount: { max: 1, min: 1 } }),
      ...overrides
    }
  }

  beforeEach(() => {
    pushFrame.mockReset()
    resetVadSession.mockClear()
    stopTrack.mockReset()
    addModule.mockClear()
    connect.mockReset()
    disconnect.mockReset()
    portHandler = null

    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        audio: { pushFrame, resetVadSession },
        recording: {
          pushFrame: jest.fn(),
          recordDiscontinuity: jest.fn().mockResolvedValue({ success: true }),
          stop: jest.fn().mockResolvedValue({ success: true, data: {} })
        }
      }
    })

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        enumerateDevices: jest.fn().mockResolvedValue([
          { kind: 'audioinput', deviceId: '', label: '', groupId: 'g' },
          { kind: 'audioinput', deviceId: 'mic-1', label: 'Pulpit', groupId: 'g' },
          { kind: 'audioinput', deviceId: '__system_default__', label: 'Bogus', groupId: 'g' },
          { kind: 'videoinput', deviceId: 'cam', label: 'Cam', groupId: 'g' }
        ]),
        getUserMedia: jest.fn().mockResolvedValue({
          getTracks: () => [mockTrack()],
          getAudioTracks: () => [mockTrack()]
        })
      }
    })

    class FakeWorklet {
      port: {
        onmessage: ((event: MessageEvent) => void) | null
        postMessage: jest.Mock
      }
      constructor() {
        this.port = {
          onmessage: null,
          postMessage: jest.fn()
        }
        Object.defineProperty(this.port, 'onmessage', {
          set(handler: ((event: MessageEvent) => void) | null) {
            portHandler = handler
          }
        })
      }
      disconnect = disconnect
      connect = connect
    }

    class FakeContext {
      sampleRate = 48_000
      state = 'running'
      destination = { id: 'destination' }
      audioWorklet = { addModule }
      createMediaStreamSource = jest.fn(() => ({ connect, disconnect }))
      createGain = jest.fn(() => ({
        gain: { value: 1 },
        connect,
        disconnect
      }))
      resume = jest.fn().mockResolvedValue(undefined)
      close = jest.fn().mockResolvedValue(undefined)
    }

    global.AudioContext = FakeContext as unknown as typeof AudioContext
    global.AudioWorkletNode = FakeWorklet as unknown as typeof AudioWorkletNode
  })

  afterEach(() => {
    audioCaptureService.stop()
  })

  it('lists only audio input devices', async () => {
    await expect(audioCaptureService.listDevices()).resolves.toEqual([
      { deviceId: 'mic-1', label: 'Pulpit', groupId: 'g' }
    ])
  })

  it('requests getUserMedia without forcing channelCount:1 (mono mix is in the worklet)', async () => {
    await audioCaptureService.start({ deviceId: 'mic-1', processingEnabled: false })
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        deviceId: { exact: 'mic-1' }
      }
    })
    expect(addModule).toHaveBeenCalledWith('test-file-stub')
    expect(String(addModule.mock.calls[0]?.[0])).not.toMatch(/^data:/)
    expect(connect).toHaveBeenCalled()
    expect(audioCaptureService.isRunning).toBe(true)
  })

  it('pushes downsampled PCM16 frames and stops tracks on stop', async () => {
    await audioCaptureService.start({ processingEnabled: true })
    const native = new Float32Array(Math.round(48_000 * 0.02))
    native.fill(0.5)
    portHandler?.({ data: { rms: 0.5, samples: native } } as MessageEvent)
    expect(pushFrame).toHaveBeenCalled()
    const frame = pushFrame.mock.calls[0][0] as Int16Array
    expect(frame).toBeInstanceOf(Int16Array)
    expect(frame.length).toBeGreaterThan(0)

    audioCaptureService.stop()
    expect(stopTrack).toHaveBeenCalled()
    expect(audioCaptureService.isRunning).toBe(false)
  })

  it('discards a stale getUserMedia result when start is overlapped', async () => {
    const staleStop = jest.fn()
    const liveStop = jest.fn()
    let releaseStale: ((stream: MediaStream) => void) | undefined
    const getUserMedia = navigator.mediaDevices.getUserMedia as jest.Mock
    getUserMedia
      .mockImplementationOnce(
        () =>
          new Promise<MediaStream>((resolve) => {
            releaseStale = resolve
          })
      )
      .mockResolvedValueOnce({
        getTracks: () => [mockTrack({ stop: liveStop })],
        getAudioTracks: () => [mockTrack({ stop: liveStop })]
      })

    const first = audioCaptureService.start({ processingEnabled: true })
    const second = audioCaptureService.start({ processingEnabled: true })
    releaseStale?.({ getTracks: () => [{ stop: staleStop }] } as MediaStream)
    await Promise.all([first, second])

    expect(staleStop).toHaveBeenCalled()
    expect(audioCaptureService.isRunning).toBe(true)
  })

  it('does not stop a newer session when a stale start is cancelled', async () => {
    const staleStop = jest.fn()
    const liveStop = jest.fn()
    let releaseStale: ((stream: MediaStream) => void) | undefined
    const getUserMedia = navigator.mediaDevices.getUserMedia as jest.Mock
    getUserMedia
      .mockImplementationOnce(
        () =>
          new Promise<MediaStream>((resolve) => {
            releaseStale = resolve
          })
      )
      .mockResolvedValueOnce({
        getTracks: () => [mockTrack({ stop: liveStop })],
        getAudioTracks: () => [mockTrack({ stop: liveStop })]
      })

    const first = audioCaptureService.start({ processingEnabled: true })
    const second = audioCaptureService.start({ processingEnabled: true })
    releaseStale?.({ getTracks: () => [{ stop: staleStop }] } as MediaStream)
    const staleResult = await first
    await second

    audioCaptureService.stopIfGeneration(staleResult.generation)
    expect(audioCaptureService.isRunning).toBe(true)
    expect(staleResult.started).toBe(false)
  })

  it('retries without an exact device id when the selected device is overconstrained', async () => {
    const getUserMedia = navigator.mediaDevices.getUserMedia as jest.Mock
    getUserMedia.mockRejectedValueOnce(
      Object.assign(new Error('gone'), { name: 'OverconstrainedError', constraint: 'deviceId' })
    )

    const result = await audioCaptureService.start({
      deviceId: 'missing-mic',
      processingEnabled: true
    })
    expect(result.fallbackToDefault).toBe(true)
    expect(result.started).toBe(true)
    expect(getUserMedia).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        audio: expect.objectContaining({ deviceId: { exact: 'missing-mic' } })
      })
    )
    expect(getUserMedia).toHaveBeenNthCalledWith(2, {
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    })
    expect(audioCaptureService.isRunning).toBe(true)
  })

  it('retries without an exact device id when Overconstrained omits the constraint name', async () => {
    const getUserMedia = navigator.mediaDevices.getUserMedia as jest.Mock
    getUserMedia.mockRejectedValueOnce(
      Object.assign(new Error('gone'), { name: 'OverconstrainedError' })
    )

    const result = await audioCaptureService.start({
      deviceId: 'missing-mic',
      processingEnabled: true
    })
    expect(result.fallbackToDefault).toBe(true)
    expect(result.started).toBe(true)
  })

  it('does not fall back to another device when processing constraints fail', async () => {
    const getUserMedia = navigator.mediaDevices.getUserMedia as jest.Mock
    getUserMedia.mockRejectedValueOnce(
      Object.assign(new Error('processing'), {
        name: 'OverconstrainedError',
        constraint: 'echoCancellation'
      })
    )
    const onError = jest.fn()
    audioCaptureService.onError(onError)

    await expect(
      audioCaptureService.start({
        deviceId: 'mic-1',
        processingEnabled: true
      })
    ).rejects.toThrow(
      'This microphone rejected processing settings. Turn off Microphone processing and try again.'
    )
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    expect(onError).toHaveBeenCalledWith(
      'This microphone rejected processing settings. Turn off Microphone processing and try again.'
    )
    expect(audioCaptureService.isRunning).toBe(false)
  })

  it('retries without an exact device id when the selected device is not found', async () => {
    const getUserMedia = navigator.mediaDevices.getUserMedia as jest.Mock
    getUserMedia.mockRejectedValueOnce(Object.assign(new Error('gone'), { name: 'NotFoundError' }))

    const result = await audioCaptureService.start({
      deviceId: 'missing-mic',
      processingEnabled: true
    })
    expect(result.fallbackToDefault).toBe(true)
    expect(result.started).toBe(true)
    expect(audioCaptureService.isRunning).toBe(true)
  })

  it('stops capture and reports when the input track ends', async () => {
    const onError = jest.fn()
    let endedHandler: (() => void) | undefined
    const getUserMedia = navigator.mediaDevices.getUserMedia as jest.Mock
    getUserMedia.mockResolvedValueOnce({
      getTracks: () => [
        mockTrack({
          addEventListener: (event: string, handler: () => void) => {
            if (event === 'ended') endedHandler = handler
          }
        })
      ],
      getAudioTracks: () => [
        mockTrack({
          addEventListener: (event: string, handler: () => void) => {
            if (event === 'ended') endedHandler = handler
          }
        })
      ]
    })

    audioCaptureService.onError(onError)
    const result = await audioCaptureService.start({ processingEnabled: true })
    const resultGeneration = result.generation
    expect(audioCaptureService.isRunning).toBe(true)

    endedHandler?.()
    expect(onError).toHaveBeenCalledWith(
      'The input device was disconnected. Choose another microphone and try again.'
    )
    expect(audioCaptureService.isRunning).toBe(false)
    expect(audioCaptureService.currentGeneration).not.toBe(resultGeneration)
    expect(resetVadSession).toHaveBeenCalled()
  })

  it('treats a track that is already ended as a disconnect', async () => {
    const onError = jest.fn()
    const getUserMedia = navigator.mediaDevices.getUserMedia as jest.Mock
    getUserMedia.mockResolvedValueOnce({
      getTracks: () => [mockTrack({ readyState: 'ended' })],
      getAudioTracks: () => [mockTrack({ readyState: 'ended' })]
    })

    audioCaptureService.onError(onError)
    const result = await audioCaptureService.start({ processingEnabled: true })
    expect(result.started).toBe(true)
    expect(audioCaptureService.isRunning).toBe(false)
    expect(audioCaptureService.currentGeneration).not.toBe(result.generation)
    expect(onError).toHaveBeenCalledWith(
      'The input device was disconnected. Choose another microphone and try again.'
    )
  })

  it('inspectDeviceTopology opens a short-lived stream without forcing mono', async () => {
    const stop = jest.fn()
    const getUserMedia = navigator.mediaDevices.getUserMedia as jest.Mock
    getUserMedia.mockResolvedValueOnce({
      getTracks: () => [{ stop }],
      getAudioTracks: () => [
        {
          stop,
          getSettings: () => ({ channelCount: 8, sampleRate: 48_000, deviceId: 'iface-1' }),
          getCapabilities: () => ({ channelCount: { max: 8, min: 1 } })
        }
      ]
    })

    const topology = await audioCaptureService.inspectDeviceTopology('iface-1')
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        deviceId: { exact: 'iface-1' }
      }
    })
    expect(topology.channelCount).toBe(8)
    expect(topology.provenance).toBe('CAPTURE_DEVICE')
    expect(topology.sampleRate).toBe(48_000)
    expect(topology.channels).toHaveLength(8)
    expect(stop).toHaveBeenCalled()
    expect(audioCaptureService.isRunning).toBe(false)
  })

  it('finalizes an active recording when capture stop is called', async () => {
    await audioCaptureService.start({ processingEnabled: true })
    audioCaptureService.setRecordingEnabled(true)
    audioCaptureService.stop()
    expect(window.api.recording.recordDiscontinuity).toHaveBeenCalledWith('capture_stopped')
    expect(window.api.recording.stop).toHaveBeenCalled()
    expect(audioCaptureService.isRecordingTeeEnabled).toBe(false)
  })

  it('records capture_restart on start overlap without stopping the writer', async () => {
    await audioCaptureService.start({ processingEnabled: true })
    audioCaptureService.setRecordingEnabled(true)
    ;(window.api.recording.recordDiscontinuity as jest.Mock).mockClear()
    ;(window.api.recording.stop as jest.Mock).mockClear()
    await audioCaptureService.start({ processingEnabled: true })
    expect(window.api.recording.recordDiscontinuity).toHaveBeenCalledWith('capture_restart')
    expect(window.api.recording.stop).not.toHaveBeenCalled()
    expect(audioCaptureService.isRecordingTeeEnabled).toBe(true)
  })

  it('gates audio:push-frame on liveCaptureEnabled while still streaming recording frames and deriving active topology', async () => {
    await audioCaptureService.start({ processingEnabled: true, liveCaptureEnabled: false })
    audioCaptureService.setRecordingEnabled(true)
    expect(audioCaptureService.getActiveTopology()?.channelCount).toBe(1)

    const native = new Float32Array(Math.round(48_000 * 0.02)).fill(0.4)
    const interleaved = new Float32Array(native)
    portHandler?.({ data: { rms: 0.4, samples: native, interleaved } } as MessageEvent)
    expect(pushFrame).not.toHaveBeenCalled()
    expect(window.api.recording.pushFrame).toHaveBeenCalledTimes(1)

    audioCaptureService.setLiveCaptureEnabled(true)
    portHandler?.({ data: { rms: 0.4, samples: native, interleaved } } as MessageEvent)
    expect(pushFrame).toHaveBeenCalledTimes(1)

    resetVadSession.mockClear()
    audioCaptureService.setLiveCaptureEnabled(false)
    expect(resetVadSession).toHaveBeenCalledTimes(1)

    audioCaptureService.setRecordingEnabled(false)
    audioCaptureService.stop()
    expect(audioCaptureService.getActiveTopology()).toBeNull()
  })

  it('starts capture when track omits channelCount and drops missing deviceId on fallbackToDefault', async () => {
    const getUserMedia = navigator.mediaDevices.getUserMedia as jest.Mock
    getUserMedia
      .mockRejectedValueOnce(
        Object.assign(new Error('gone'), { name: 'OverconstrainedError', constraint: 'deviceId' })
      )
      .mockResolvedValueOnce({
        getTracks: () => [
          mockTrack({
            getSettings: () => ({ sampleRate: 48_000, deviceId: 'default-mic' }),
            getCapabilities: () => ({})
          })
        ],
        getAudioTracks: () => [
          mockTrack({
            getSettings: () => ({ sampleRate: 48_000, deviceId: 'default-mic' }),
            getCapabilities: () => ({})
          })
        ]
      })

    const result = await audioCaptureService.start({
      deviceId: 'missing-mic',
      processingEnabled: true
    })
    expect(result.started).toBe(true)
    expect(result.fallbackToDefault).toBe(true)
    expect(audioCaptureService.isRunning).toBe(true)
    expect(audioCaptureService.getActiveTopology()).toBeNull()

    // Also verify fallbackToDefault with reported channelCount uses default-mic, not missing-mic
    audioCaptureService.stop()
    getUserMedia
      .mockRejectedValueOnce(
        Object.assign(new Error('gone'), { name: 'OverconstrainedError', constraint: 'deviceId' })
      )
      .mockResolvedValueOnce({
        getTracks: () => [
          mockTrack({
            getSettings: () => ({ channelCount: 1, sampleRate: 48_000, deviceId: 'default-mic' })
          })
        ],
        getAudioTracks: () => [
          mockTrack({
            getSettings: () => ({ channelCount: 1, sampleRate: 48_000, deviceId: 'default-mic' })
          })
        ]
      })

    const result2 = await audioCaptureService.start({
      deviceId: 'missing-mic',
      processingEnabled: true
    })
    expect(result2.fallbackToDefault).toBe(true)
    expect(audioCaptureService.getActiveTopology()?.channels[0]?.id).toMatch(/^device:default-mic:/)
  })

  it('inserts a 7200 Hz lowpass BiquadFilterNode when processingEnabled is true and bypasses when false', async () => {
    const biquadConnect = jest.fn()
    const biquadDisconnect = jest.fn()
    const biquadNodes: Array<{
      type: string
      frequency: { value: number }
      Q: { value: number }
    }> = []

    const BaseContext = global.AudioContext as unknown as new () => Record<string, unknown>
    class ContextWithBiquad extends BaseContext {
      createBiquadFilter = jest.fn(() => {
        const node = {
          type: 'allpass',
          frequency: { value: 0 },
          Q: { value: 0 },
          connect: biquadConnect,
          disconnect: biquadDisconnect
        }
        biquadNodes.push(node)
        return node
      })
    }
    global.AudioContext = ContextWithBiquad as unknown as typeof AudioContext

    await audioCaptureService.start({ processingEnabled: true })
    expect(biquadNodes).toHaveLength(1)
    expect(biquadNodes[0]).toMatchObject({
      type: 'lowpass',
      frequency: { value: 7200 },
      Q: { value: 0.7071 }
    })
    expect(biquadConnect).toHaveBeenCalled()

    audioCaptureService.stop()
    expect(biquadDisconnect).toHaveBeenCalled()

    await audioCaptureService.start({ processingEnabled: false })
    expect(biquadNodes).toHaveLength(1)
  })
})
