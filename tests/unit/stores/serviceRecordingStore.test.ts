/**
 * @jest-environment jsdom
 */
const ensureServiceRunForLiveMock = jest.fn()
const ensureServiceRunForFallbackMock = jest.fn()

jest.mock('../../../src/renderer/src/live/serviceEventInstrumentation', () => ({
  ensureServiceRunForLive: (...args: unknown[]) => ensureServiceRunForLiveMock(...args),
  ensureServiceRunForFallback: (...args: unknown[]) => ensureServiceRunForFallbackMock(...args)
}))

import { audioCaptureService } from '../../../src/renderer/src/audio/audioCaptureService'
import { useAudioTopologyStore } from '../../../src/renderer/src/stores/audioTopologyStore'
import { useServiceRecordingStore } from '../../../src/renderer/src/stores/serviceRecordingStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

describe('serviceRecordingStore (CLN-13)', () => {
  const pushAudioFrame = jest.fn()
  const resetVadSession = jest.fn().mockResolvedValue({ success: true })
  const pushRecordingFrame = jest.fn()
  const recordingStart = jest.fn()
  const recordingStop = jest.fn()
  const recordingStatus = jest.fn()
  const addMappingSegment = jest.fn().mockResolvedValue({ success: true })
  const recordDiscontinuity = jest.fn().mockResolvedValue({ success: true })
  const getSnapshot = jest.fn()
  const appendMapping = jest.fn()
  const closeMapping = jest.fn().mockResolvedValue({ success: true })
  const stopTrack = jest.fn()
  let portHandler: ((event: MessageEvent) => void) | null = null

  beforeEach(() => {
    ensureServiceRunForLiveMock.mockReset().mockResolvedValue('run-1')
    ensureServiceRunForFallbackMock.mockReset()
    pushAudioFrame.mockReset()
    resetVadSession.mockClear()
    pushRecordingFrame.mockReset()
    recordingStart.mockReset().mockResolvedValue({
      success: true,
      data: {
        active: true,
        recordingId: 'rec-1',
        fileName: 'service.wav',
        sampleCount: 0,
        channelCount: 2,
        sampleRate: 48_000,
        serviceRunId: 'run-1',
        startedAt: '2026-01-01T00:00:00.000Z'
      }
    })
    recordingStop.mockReset().mockResolvedValue({
      success: true,
      data: { id: 'rec-1', fileName: 'service.wav' }
    })
    recordingStatus.mockReset().mockResolvedValue({ success: true, data: { active: false } })
    addMappingSegment.mockClear()
    recordDiscontinuity.mockClear()
    getSnapshot.mockReset().mockResolvedValue({
      success: true,
      data: { active: true, runId: 'run-1', serviceUs: 1000 }
    })
    appendMapping.mockReset().mockResolvedValue({ success: true, data: { id: 'seg-1' } })
    closeMapping.mockClear()
    stopTrack.mockReset()
    portHandler = null

    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        audio: { pushFrame: pushAudioFrame, resetVadSession },
        recording: {
          start: recordingStart,
          stop: recordingStop,
          status: recordingStatus,
          pushFrame: pushRecordingFrame,
          addMappingSegment,
          recordDiscontinuity
        },
        serviceClock: {
          getSnapshot,
          appendMapping,
          closeMapping
        }
      }
    })

    const track = {
      stop: stopTrack,
      readyState: 'live',
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      getSettings: () => ({ channelCount: 2, sampleRate: 48_000, deviceId: 'iface-1' }),
      getCapabilities: () => ({ channelCount: { max: 2, min: 1 } })
    }

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: jest.fn().mockResolvedValue({
          getTracks: () => [track],
          getAudioTracks: () => [track]
        })
      }
    })

    class FakeWorklet {
      port: { onmessage: ((e: MessageEvent) => void) | null; postMessage: jest.Mock }
      constructor() {
        this.port = { onmessage: null, postMessage: jest.fn() }
        Object.defineProperty(this.port, 'onmessage', {
          set(handler: ((e: MessageEvent) => void) | null) {
            portHandler = handler
          }
        })
      }
      connect = jest.fn()
      disconnect = jest.fn()
    }

    class FakeContext {
      sampleRate = 48_000
      state = 'running'
      destination = {}
      audioWorklet = { addModule: jest.fn().mockResolvedValue(undefined) }
      createMediaStreamSource = jest.fn(() => ({ connect: jest.fn(), disconnect: jest.fn() }))
      createGain = jest.fn(() => ({
        gain: { value: 1 },
        connect: jest.fn(),
        disconnect: jest.fn()
      }))
      resume = jest.fn().mockResolvedValue(undefined)
      close = jest.fn().mockResolvedValue(undefined)
    }

    global.AudioContext = FakeContext as unknown as typeof AudioContext
    global.AudioWorkletNode = FakeWorklet as unknown as typeof AudioWorkletNode

    useSettingsStore.setState({
      audioCaptureEnabled: false,
      audioInputDeviceId: 'iface-1',
      audioProcessingEnabled: true
    })
    useAudioTopologyStore.setState({
      deviceTopology: null,
      deviceId: null
    })
    useServiceRecordingStore.setState({
      active: false,
      status: null,
      lastError: null,
      runOverrideEnabled: null,
      preflightOpen: true,
      mappingSegmentId: null
    })
  })

  afterEach(() => {
    audioCaptureService.stop()
  })

  it('coalesces repeated starts without replacing an active writer', async () => {
    const { startRecording } = useServiceRecordingStore.getState()
    expect(await Promise.all([startRecording(true), startRecording(true)])).toEqual([true, true])
    expect(await startRecording(true)).toBe(true)
    expect(recordingStart).toHaveBeenCalledTimes(1)
    expect(audioCaptureService.isRecordingTeeEnabled).toBe(true)
  })

  it('finalizes the recording when the service clock goes offline', async () => {
    await useServiceRecordingStore.getState().startRecording(true)
    getSnapshot.mockRejectedValueOnce(new Error('clock offline'))
    const saved = await useServiceRecordingStore.getState().stopRecording()
    expect(saved).toMatchObject({ id: 'rec-1' })
    expect(recordingStop).toHaveBeenCalledTimes(1)
    expect(audioCaptureService.isRecordingTeeEnabled).toBe(false)
  })

  it('keeps recording if neither stop nor the status check can be confirmed', async () => {
    await useServiceRecordingStore.getState().startRecording(true)
    recordingStop.mockRejectedValueOnce(new Error('stop lost'))
    recordingStatus.mockRejectedValueOnce(new Error('status lost'))
    expect(await useServiceRecordingStore.getState().stopRecording()).toBeNull()
    expect(useServiceRecordingStore.getState().active).toBe(true)
    expect(audioCaptureService.isRecordingTeeEnabled).toBe(true)
    expect(useServiceRecordingStore.getState().lastError).toBe('stop lost')
  })

  it('refuses to attach an old recording request to a different service', async () => {
    getSnapshot.mockResolvedValueOnce({ success: true, data: { active: true, runId: 'run-2' } })
    expect(await useServiceRecordingStore.getState().startRecording(true)).toBe(false)
    expect(recordingStart).not.toHaveBeenCalled()
  })

  it('opens getUserMedia once, skips audio:push-frame when audioCaptureEnabled is false, and stops capture on stopRecording', async () => {
    const started = await useServiceRecordingStore.getState().startRecording(true)
    expect(started).toBe(true)
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1)
    expect(audioCaptureService.isRunning).toBe(true)
    expect(audioCaptureService.isLiveCaptureEnabled).toBe(false)
    expect(useAudioTopologyStore.getState().deviceTopology?.channelCount).toBe(2)

    const native = new Float32Array(Math.round(48_000 * 0.02)).fill(0.25)
    const interleaved = new Float32Array(native.length * 2).fill(0.25)
    portHandler?.({
      data: { rms: 0.2, samples: native, interleaved, channelCount: 2 }
    } as MessageEvent)

    expect(pushRecordingFrame).toHaveBeenCalledTimes(1)
    expect(pushAudioFrame).not.toHaveBeenCalled()

    await useServiceRecordingStore.getState().stopRecording()
    expect(recordingStop).toHaveBeenCalledTimes(1)
    expect(audioCaptureService.isRunning).toBe(false)
    expect(stopTrack).toHaveBeenCalled()
    expect(recordDiscontinuity).not.toHaveBeenCalled()
  })

  it('cleans up capture stream if recording.start fails when audioCaptureEnabled is false', async () => {
    recordingStart.mockResolvedValueOnce({
      success: false,
      error: { message: 'disk full' }
    })

    const started = await useServiceRecordingStore.getState().startRecording(true)
    expect(started).toBe(false)
    expect(audioCaptureService.isRunning).toBe(false)
    expect(stopTrack).toHaveBeenCalled()
    expect(recordDiscontinuity).not.toHaveBeenCalled()
  })

  it('keeps capture running after stopRecording when audioCaptureEnabled is true', async () => {
    useSettingsStore.setState({ audioCaptureEnabled: true })

    const started = await useServiceRecordingStore.getState().startRecording(true)
    expect(started).toBe(true)
    expect(audioCaptureService.isLiveCaptureEnabled).toBe(true)

    await useServiceRecordingStore.getState().stopRecording()
    expect(audioCaptureService.isRunning).toBe(true)
  })

  it('reuses in-flight start when audioCaptureService isOpening and stores fallback topology under default key', async () => {
    useSettingsStore.setState({ audioCaptureEnabled: true, audioInputDeviceId: 'missing-mic' })
    const getUserMedia = navigator.mediaDevices.getUserMedia as jest.Mock
    let rejectFirst!: (err: Error) => void
    getUserMedia
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectFirst = reject
          })
      )
      .mockResolvedValueOnce({
        getTracks: () => [
          {
            stop: stopTrack,
            readyState: 'live',
            addEventListener: jest.fn(),
            removeEventListener: jest.fn(),
            getSettings: () => ({ channelCount: 1, sampleRate: 48_000, deviceId: 'default-mic' }),
            getCapabilities: () => ({ channelCount: { max: 1, min: 1 } })
          }
        ],
        getAudioTracks: () => [
          {
            stop: stopTrack,
            readyState: 'live',
            addEventListener: jest.fn(),
            removeEventListener: jest.fn(),
            getSettings: () => ({ channelCount: 1, sampleRate: 48_000, deviceId: 'default-mic' }),
            getCapabilities: () => ({ channelCount: { max: 1, min: 1 } })
          }
        ]
      })

    const liveStart = audioCaptureService.start({
      deviceId: 'missing-mic',
      processingEnabled: true,
      liveCaptureEnabled: true
    })
    const recordingStartPromise = useServiceRecordingStore.getState().startRecording(true)

    rejectFirst(
      Object.assign(new Error('gone'), { name: 'OverconstrainedError', constraint: 'deviceId' })
    )
    await liveStart
    const recOk = await recordingStartPromise

    expect(recOk).toBe(true)
    expect(recordingStart).toHaveBeenCalledWith(
      expect.objectContaining({ deviceId: '__system_default__' })
    )
    // 1 failed missing-mic + 1 fallback default (no extra getUserMedia from startRecording)
    expect(getUserMedia).toHaveBeenCalledTimes(2)
    expect(useAudioTopologyStore.getState().deviceId).toBe('__system_default__')
  })
})
