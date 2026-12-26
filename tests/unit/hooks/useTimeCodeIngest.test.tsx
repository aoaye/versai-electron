/**
 * @jest-environment jsdom
 */
import { act, render } from '@testing-library/react'
import { audioCaptureService } from '../../../src/renderer/src/audio/audioCaptureService'
import { useTimeCodeIngest } from '../../../src/renderer/src/hooks/useTimeCodeIngest'
import { useServiceRecordingStore } from '../../../src/renderer/src/stores/serviceRecordingStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

jest.mock('../../../src/renderer/src/timeCode/ltcProvider', () => ({
  LtcProvider: jest.fn().mockImplementation(() => ({
    enable: jest.fn(),
    disable: jest.fn(),
    push: jest.fn()
  }))
}))

jest.mock('../../../src/renderer/src/timeCode/mtcProvider', () => ({
  MtcProvider: jest.fn().mockImplementation(() => ({
    enable: jest.fn(),
    disable: jest.fn()
  }))
}))

jest.mock('../../../src/renderer/src/timeCode/timeCodeIngestController', () => ({
  TimeCodeIngestController: jest.fn().mockImplementation(() => ({
    start: jest.fn(),
    stop: jest.fn(),
    disable: jest.fn().mockResolvedValue(undefined),
    markDisconnected: jest.fn().mockResolvedValue(undefined),
    updateSettings: jest.fn(),
    onDiagnostics: jest.fn(() => () => undefined)
  }))
}))

function Harness(): null {
  useTimeCodeIngest()
  return null
}

describe('VRS-365 useTimeCodeIngest independent LTC consumer', () => {
  const startSpy = jest.spyOn(audioCaptureService, 'start')
  const stopSpy = jest.spyOn(audioCaptureService, 'stop')
  const setLtcChannelSpy = jest.spyOn(audioCaptureService, 'setLtcChannelIndex')

  beforeEach(() => {
    jest.clearAllMocks()
    useSettingsStore.setState({
      audioCaptureEnabled: false,
      audioInputDeviceId: 'usb-1',
      audioProcessingEnabled: true,
      ltcEnabled: false,
      ltcAudioDeviceId: '',
      ltcChannelIndex: 0,
      mtcEnabled: false,
      timeCodeDiagnosticsEnabled: false
    })
    useServiceRecordingStore.setState({ active: false })
    Object.defineProperty(audioCaptureService, 'isRunning', {
      configurable: true,
      get: () => false
    })
    Object.defineProperty(audioCaptureService, 'isOpening', {
      configurable: true,
      get: () => false
    })
    Object.defineProperty(audioCaptureService, 'nativeSampleRate', {
      configurable: true,
      get: () => 48_000
    })
    startSpy.mockResolvedValue({ generation: 1, started: true, fallbackToDefault: false })
  })

  it('opens the shared stream with liveCaptureEnabled: false when only LTC is enabled and keeps LTC attached across transcription toggles', async () => {
    useSettingsStore.setState({ ltcEnabled: true, audioCaptureEnabled: false })
    const { unmount } = render(<Harness />)

    await act(async () => {
      await Promise.resolve()
    })

    expect(startSpy).toHaveBeenCalledWith({
      deviceId: 'usb-1',
      processingEnabled: true,
      liveCaptureEnabled: false
    })
    expect(setLtcChannelSpy).toHaveBeenCalledWith(0)

    // Toggling transcription on and off must NOT tear down or recreate the LTC attachment.
    setLtcChannelSpy.mockClear()
    act(() => {
      useSettingsStore.setState({ audioCaptureEnabled: true })
    })
    act(() => {
      useSettingsStore.setState({ audioCaptureEnabled: false })
    })
    expect(setLtcChannelSpy).not.toHaveBeenCalledWith(-1)
    expect(stopSpy).not.toHaveBeenCalled()

    unmount()
  })

  it('does not open a second stream when ltcAudioDeviceId mismatches audioInputDeviceId', async () => {
    useSettingsStore.setState({
      ltcEnabled: true,
      ltcAudioDeviceId: 'other-device',
      audioInputDeviceId: 'usb-1'
    })
    render(<Harness />)

    await act(async () => {
      await Promise.resolve()
    })

    expect(startSpy).not.toHaveBeenCalled()
    expect(setLtcChannelSpy).toHaveBeenCalledWith(-1)
  })
})
