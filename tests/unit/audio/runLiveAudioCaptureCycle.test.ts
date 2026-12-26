/**
 * @jest-environment jsdom
 */
import { audioCaptureService } from '../../../src/renderer/src/audio/audioCaptureService'
import { runLiveAudioCaptureCycle } from '../../../src/renderer/src/audio/runLiveAudioCaptureCycle'
import { useAudioCaptureStore } from '../../../src/renderer/src/stores/audioCaptureStore'
import { useServiceRecordingStore } from '../../../src/renderer/src/stores/serviceRecordingStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

describe('VRS-365 runLiveAudioCaptureCycle consumer coordination', () => {
  const startSpy = jest.spyOn(audioCaptureService, 'start')
  const stopSpy = jest.spyOn(audioCaptureService, 'stop')
  const stopIfGenSpy = jest.spyOn(audioCaptureService, 'stopIfGeneration')
  const setLiveSpy = jest.spyOn(audioCaptureService, 'setLiveCaptureEnabled')
  const listDevicesSpy = jest.spyOn(audioCaptureService, 'listDevices')

  beforeEach(() => {
    jest.clearAllMocks()
    useSettingsStore.setState({
      audioCaptureEnabled: false,
      audioInputDeviceId: '',
      audioProcessingEnabled: true,
      ltcEnabled: false,
      ltcAudioDeviceId: ''
    })
    useServiceRecordingStore.setState({ active: false })
    useAudioCaptureStore.setState({
      isCapturing: false,
      levelRms: 0,
      error: null,
      permission: 'unknown',
      devices: []
    })
    Object.defineProperty(audioCaptureService, 'isRunning', {
      configurable: true,
      get: () => false
    })
    Object.defineProperty(audioCaptureService, 'isRecordingTeeEnabled', {
      configurable: true,
      get: () => false
    })
    Object.defineProperty(audioCaptureService, 'currentLtcChannelIndex', {
      configurable: true,
      get: () => -1
    })
    listDevicesSpy.mockResolvedValue([])
  })

  it('keeps the shared stream alive when stopping transcription while LTC is active', async () => {
    useSettingsStore.setState({ audioCaptureEnabled: false, ltcEnabled: true })
    Object.defineProperty(audioCaptureService, 'currentLtcChannelIndex', {
      configurable: true,
      get: () => 0
    })

    const result = await runLiveAudioCaptureCycle(() => false)
    expect(result).toBeNull()
    expect(setLiveSpy).toHaveBeenCalledWith(false)
    expect(stopSpy).not.toHaveBeenCalled()
    expect(useAudioCaptureStore.getState().isCapturing).toBe(false)
  })

  it('reuses an already-running LTC stream when transcription joins without reopening getUserMedia', async () => {
    useSettingsStore.setState({
      audioCaptureEnabled: true,
      ltcEnabled: true,
      audioInputDeviceId: 'usb-1'
    })
    Object.defineProperty(audioCaptureService, 'isRunning', {
      configurable: true,
      get: () => true
    })
    Object.defineProperty(audioCaptureService, 'currentLtcChannelIndex', {
      configurable: true,
      get: () => 1
    })

    const result = await runLiveAudioCaptureCycle(() => false)
    expect(startSpy).not.toHaveBeenCalled()
    expect(setLiveSpy).toHaveBeenCalledWith(true)
    expect(useAudioCaptureStore.getState().isCapturing).toBe(true)
    expect(result).toEqual({ appliedDeviceId: 'usb-1', processing: true })
  })

  it('stops the shared stream when the last consumer (transcription) turns off', async () => {
    useSettingsStore.setState({ audioCaptureEnabled: false, ltcEnabled: false })
    await runLiveAudioCaptureCycle(() => false)
    expect(setLiveSpy).toHaveBeenCalledWith(false)
    expect(stopSpy).toHaveBeenCalledTimes(1)
  })

  it('does not kill an active LTC stream when a transcription start is cancelled or throws', async () => {
    useSettingsStore.setState({ audioCaptureEnabled: true, ltcEnabled: true })
    startSpy.mockResolvedValueOnce({ generation: 7, started: true, fallbackToDefault: false })

    const cancelledResult = await runLiveAudioCaptureCycle(() => true)
    expect(cancelledResult).toBeNull()
    expect(stopIfGenSpy).not.toHaveBeenCalled()

    startSpy.mockRejectedValueOnce(new Error('device busy'))
    const errorResult = await runLiveAudioCaptureCycle(() => false)
    expect(errorResult).toBeNull()
    expect(stopSpy).not.toHaveBeenCalled()
  })

  it('waits for an in-flight open from another consumer and reuses the resulting stream', async () => {
    let running = false
    Object.defineProperty(audioCaptureService, 'isOpening', {
      configurable: true,
      get: () => !running
    })
    Object.defineProperty(audioCaptureService, 'isRunning', {
      configurable: true,
      get: () => running
    })
    const waitSpy = jest
      .spyOn(audioCaptureService, 'waitForPendingStart')
      .mockImplementationOnce(async () => {
        running = true
        return { generation: 2, started: true, fallbackToDefault: false }
      })
    useSettingsStore.setState({ audioCaptureEnabled: true, audioInputDeviceId: 'usb-1' })

    const result = await runLiveAudioCaptureCycle(() => false)
    expect(waitSpy).toHaveBeenCalledTimes(1)
    expect(startSpy).not.toHaveBeenCalled()
    expect(useAudioCaptureStore.getState().isCapturing).toBe(true)
    expect(result).toEqual({ appliedDeviceId: 'usb-1', processing: true })
    waitSpy.mockRestore()
  })
})
