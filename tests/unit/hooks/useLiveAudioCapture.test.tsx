/**
 * @jest-environment jsdom
 */
import { act, renderHook, waitFor } from '@testing-library/react'
import { audioCaptureService } from '../../../src/renderer/src/audio/audioCaptureService'
import { useLiveAudioCapture } from '../../../src/renderer/src/hooks/useLiveAudioCapture'
import { useAudioCaptureStore } from '../../../src/renderer/src/stores/audioCaptureStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

jest.mock('../../../src/renderer/src/audio/audioCaptureService', () => ({
  audioCaptureService: {
    start: jest.fn(),
    stop: jest.fn(),
    stopIfGeneration: jest.fn(),
    listDevices: jest.fn(),
    onLevel: jest.fn(() => () => undefined),
    onError: jest.fn(() => () => undefined),
    setLiveCaptureEnabled: jest.fn(),
    setChannelMode: jest.fn(),
    getActiveTopology: jest.fn(() => null),
    isRecordingTeeEnabled: false,
    currentGeneration: 0,
    isRunning: false,
    isOpening: false
  }
}))

const service = audioCaptureService as jest.Mocked<typeof audioCaptureService> & {
  currentGeneration: number
  isRunning: boolean
  isOpening: boolean
}

describe('useLiveAudioCapture', () => {
  beforeEach(() => {
    service.start.mockReset()
    service.stop.mockReset()
    service.stopIfGeneration.mockReset()
    service.listDevices.mockReset()
    service.listDevices.mockResolvedValue([])
    service.currentGeneration = 0
    service.isRunning = false
    service.isOpening = false
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: new EventTarget()
    })
    useSettingsStore.setState({
      audioCaptureEnabled: false,
      audioInputDeviceId: '',
      audioProcessingEnabled: true,
      updateSettings: jest.fn().mockResolvedValue(undefined)
    })
    useAudioCaptureStore.setState({
      devices: [],
      levelRms: 0,
      isCapturing: false,
      permission: 'unknown',
      error: null
    })
  })

  it('joins and leaves an active recording without restarting or stopping its input', async () => {
    Object.assign(service, { isRecordingTeeEnabled: true, isRunning: true })
    try {
      const { unmount } = renderHook(() => useLiveAudioCapture())
      act(() => useSettingsStore.setState({ audioCaptureEnabled: true }))
      await waitFor(() => expect(useAudioCaptureStore.getState().isCapturing).toBe(true))
      act(() => useSettingsStore.setState({ audioCaptureEnabled: false }))
      await waitFor(() => expect(useAudioCaptureStore.getState().isCapturing).toBe(false))
      expect(service.start).not.toHaveBeenCalled()
      expect(service.stop).not.toHaveBeenCalled()
      unmount()
    } finally {
      Object.assign(service, { isRecordingTeeEnabled: false, isRunning: false })
    }
  })

  it('starts capture when enabled and stops it when disabled', async () => {
    service.start.mockImplementation(async () => {
      service.currentGeneration = 1
      service.isRunning = true
      return { generation: 1, started: true, fallbackToDefault: false }
    })

    renderHook(() => useLiveAudioCapture())
    expect(service.start).not.toHaveBeenCalled()

    await act(async () => {
      useSettingsStore.setState({ audioCaptureEnabled: true })
    })
    await waitFor(() => expect(service.start).toHaveBeenCalled())
    await waitFor(() => expect(useAudioCaptureStore.getState().isCapturing).toBe(true))

    await act(async () => {
      useSettingsStore.setState({ audioCaptureEnabled: false })
    })
    await waitFor(() => expect(useAudioCaptureStore.getState().isCapturing).toBe(false))
    expect(service.stop).toHaveBeenCalled()
  })

  it('does not keep capturing after a superseded start finishes', async () => {
    let releaseStale:
      | ((result: { generation: number; started: boolean; fallbackToDefault: boolean }) => void)
      | undefined
    service.start
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            releaseStale = resolve
          })
      )
      .mockImplementationOnce(async () => {
        service.currentGeneration = 2
        return { generation: 2, started: false, fallbackToDefault: false }
      })

    useSettingsStore.setState({ audioCaptureEnabled: true, audioInputDeviceId: '' })
    renderHook(() => useLiveAudioCapture())
    await waitFor(() => expect(service.start).toHaveBeenCalledTimes(1))

    await act(async () => {
      useSettingsStore.setState({ audioInputDeviceId: 'mic-1' })
    })
    await waitFor(() => expect(service.start).toHaveBeenCalledTimes(2))

    releaseStale?.({ generation: 1, started: true, fallbackToDefault: false })
    await waitFor(() => expect(service.start).toHaveBeenCalledTimes(2))
    expect(useAudioCaptureStore.getState().isCapturing).toBe(false)
  })

  it('starts capture once on mount when capture is already enabled', async () => {
    service.listDevices.mockResolvedValue([{ deviceId: 'mic-1', label: 'Pulpit', groupId: 'g' }])
    service.start.mockImplementation(async () => {
      service.currentGeneration = 1
      service.isRunning = true
      return { generation: 1, started: true, fallbackToDefault: false }
    })

    useSettingsStore.setState({ audioCaptureEnabled: true })
    renderHook(() => useLiveAudioCapture())
    await waitFor(() => expect(useAudioCaptureStore.getState().isCapturing).toBe(true))
    await waitFor(() => expect(service.listDevices).toHaveBeenCalled())
    expect(service.start).toHaveBeenCalledTimes(1)
  })

  it('restarts capture on devicechange after a disconnect while still enabled', async () => {
    service.start.mockImplementation(async () => {
      service.currentGeneration += 1
      service.isRunning = true
      return { generation: service.currentGeneration, started: true, fallbackToDefault: false }
    })
    useSettingsStore.setState({ audioCaptureEnabled: true })
    renderHook(() => useLiveAudioCapture())
    await waitFor(() => expect(useAudioCaptureStore.getState().isCapturing).toBe(true))

    service.isRunning = false
    useAudioCaptureStore.setState({
      isCapturing: false,
      permission: 'granted',
      error: 'The input device was disconnected. Choose another microphone and try again.'
    })
    service.listDevices.mockResolvedValue([{ deviceId: 'mic-1', label: 'Pulpit', groupId: 'g' }])
    service.start.mockClear()

    navigator.mediaDevices.dispatchEvent(new Event('devicechange'))
    await waitFor(() => expect(service.start).toHaveBeenCalled())
    await waitFor(() => expect(useAudioCaptureStore.getState().isCapturing).toBe(true))
  })

  it('does not resume capture if the operator disables it during a devicechange restart', async () => {
    service.start.mockImplementation(async () => {
      service.currentGeneration += 1
      service.isRunning = true
      return { generation: service.currentGeneration, started: true, fallbackToDefault: false }
    })
    useSettingsStore.setState({ audioCaptureEnabled: true })
    renderHook(() => useLiveAudioCapture())
    await waitFor(() => expect(useAudioCaptureStore.getState().isCapturing).toBe(true))

    let releaseRestart:
      | ((result: { generation: number; started: boolean; fallbackToDefault: boolean }) => void)
      | undefined
    service.isRunning = false
    useAudioCaptureStore.setState({
      isCapturing: false,
      permission: 'granted',
      error: 'The input device was disconnected. Choose another microphone and try again.'
    })
    service.listDevices.mockResolvedValue([{ deviceId: 'mic-1', label: 'Pulpit', groupId: 'g' }])
    service.start.mockReset()
    service.start.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releaseRestart = resolve
        })
    )

    navigator.mediaDevices.dispatchEvent(new Event('devicechange'))
    await waitFor(() => expect(service.start).toHaveBeenCalledTimes(1))

    await act(async () => {
      useSettingsStore.setState({ audioCaptureEnabled: false })
    })
    await waitFor(() => expect(useAudioCaptureStore.getState().isCapturing).toBe(false))

    service.currentGeneration = 2
    service.isRunning = true
    releaseRestart?.({ generation: 2, started: true, fallbackToDefault: false })
    await Promise.resolve()
    expect(useAudioCaptureStore.getState().isCapturing).toBe(false)
    expect(service.stopIfGeneration).toHaveBeenCalledWith(2)
  })

  it('ignores a stale device list that arrives after a newer enumerate', async () => {
    let releaseStale:
      | ((devices: { deviceId: string; label: string; groupId: string }[]) => void)
      | undefined
    service.listDevices
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            releaseStale = resolve
          })
      )
      .mockResolvedValue([{ deviceId: 'mic-2', label: 'Mixer', groupId: 'g' }])
    service.start.mockImplementation(async () => {
      service.currentGeneration = 1
      service.isRunning = true
      return { generation: 1, started: true, fallbackToDefault: false }
    })

    useSettingsStore.setState({
      audioCaptureEnabled: true,
      audioInputDeviceId: 'mic-2'
    })
    renderHook(() => useLiveAudioCapture())
    await waitFor(() => expect(useAudioCaptureStore.getState().isCapturing).toBe(true))

    navigator.mediaDevices.dispatchEvent(new Event('devicechange'))
    await waitFor(() =>
      expect(useAudioCaptureStore.getState().devices).toEqual([
        { deviceId: 'mic-2', label: 'Mixer', groupId: 'g' }
      ])
    )

    releaseStale?.([{ deviceId: 'mic-stale', label: 'Old', groupId: 'g' }])
    await Promise.resolve()
    expect(useAudioCaptureStore.getState().devices).toEqual([
      { deviceId: 'mic-2', label: 'Mixer', groupId: 'g' }
    ])
    expect(useAudioCaptureStore.getState().isCapturing).toBe(true)
    expect(useSettingsStore.getState().audioInputDeviceId).toBe('mic-2')
  })

  it('does not let a post-start empty enumerate clear a labeled device list', async () => {
    useAudioCaptureStore.setState({
      devices: [{ deviceId: 'mic-1', label: 'Pulpit', groupId: 'g' }]
    })
    service.listDevices.mockResolvedValue([])
    service.start.mockImplementation(async () => {
      service.currentGeneration = 1
      service.isRunning = true
      return { generation: 1, started: true, fallbackToDefault: false }
    })

    useSettingsStore.setState({ audioCaptureEnabled: true })
    renderHook(() => useLiveAudioCapture())
    await waitFor(() => expect(useAudioCaptureStore.getState().isCapturing).toBe(true))
    expect(useAudioCaptureStore.getState().devices).toEqual([
      { deviceId: 'mic-1', label: 'Pulpit', groupId: 'g' }
    ])
  })

  it('does not restart capture after persisting a fallback to the system default', async () => {
    service.start.mockImplementation(async () => {
      service.currentGeneration = 1
      service.isRunning = true
      return { generation: 1, started: true, fallbackToDefault: true }
    })
    useSettingsStore.setState({
      audioCaptureEnabled: true,
      audioInputDeviceId: 'mic-1',
      updateSettings: jest.fn(async (patch) => {
        useSettingsStore.setState(patch)
      })
    })
    renderHook(() => useLiveAudioCapture())
    await waitFor(() => expect(useAudioCaptureStore.getState().isCapturing).toBe(true))
    await waitFor(() => expect(useSettingsStore.getState().audioInputDeviceId).toBe(''))
    expect(service.start).toHaveBeenCalledTimes(1)
  })

  it('stops capture if capture is disabled while listing devices after start', async () => {
    let releaseList:
      | ((devices: { deviceId: string; label: string; groupId: string }[]) => void)
      | undefined
    service.start.mockImplementation(async () => {
      service.currentGeneration = 1
      service.isRunning = true
      return { generation: 1, started: true, fallbackToDefault: false }
    })
    service.listDevices.mockImplementation(
      () =>
        new Promise((resolve) => {
          releaseList = resolve
        })
    )
    useSettingsStore.setState({ audioCaptureEnabled: true })
    renderHook(() => useLiveAudioCapture())
    await waitFor(() => expect(service.start).toHaveBeenCalled())
    await waitFor(() => expect(useAudioCaptureStore.getState().isCapturing).toBe(true))

    await act(async () => {
      useSettingsStore.setState({ audioCaptureEnabled: false })
    })
    await waitFor(() => expect(useAudioCaptureStore.getState().isCapturing).toBe(false))
    releaseList?.([])
    await waitFor(() => expect(service.stopIfGeneration).toHaveBeenCalledWith(1))
  })
})
