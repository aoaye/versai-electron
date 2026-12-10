/**
 * @jest-environment jsdom
 */
import { act, renderHook, waitFor } from '@testing-library/react'
import { useLiveTranscription } from '../../../src/renderer/src/hooks/useLiveTranscription'
import { useAudioCaptureStore } from '../../../src/renderer/src/stores/audioCaptureStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

describe('useLiveTranscription', () => {
  const start = jest.fn()
  const stop = jest.fn()
  const onStatus = jest.fn()

  beforeEach(() => {
    start.mockReset()
    stop.mockReset()
    onStatus.mockReset()
    stop.mockResolvedValue({ success: true })
    start.mockResolvedValue({ success: true, data: { running: true } })
    window.api = {
      transcription: { start, stop, onStatus }
    } as unknown as typeof window.api
    useSettingsStore.setState({ audioCaptureEnabled: false })
    useAudioCaptureStore.setState({ transcriptionError: null })
  })

  it('stores the start failure message', async () => {
    start.mockResolvedValue({
      success: false,
      error: { message: 'Could not dynamically require onnxruntime_binding.node' }
    })
    renderHook(() => useLiveTranscription())
    await act(async () => {
      useSettingsStore.setState({ audioCaptureEnabled: true })
    })
    await waitFor(() =>
      expect(useAudioCaptureStore.getState().transcriptionError).toMatch(/onnxruntime_binding/)
    )
  })

  it('clears the stored error after a successful start', async () => {
    useAudioCaptureStore.setState({ transcriptionError: 'previous failure' })
    renderHook(() => useLiveTranscription())
    await act(async () => {
      useSettingsStore.setState({ audioCaptureEnabled: true })
    })
    await waitFor(() => expect(useAudioCaptureStore.getState().transcriptionError).toBeNull())
  })

  it('shows a runtime failure and clears it when recognition recovers', async () => {
    useSettingsStore.setState({ audioCaptureEnabled: true })
    renderHook(() => useLiveTranscription())
    await waitFor(() => expect(start).toHaveBeenCalled())
    const notify = onStatus.mock.calls[0][0]
    act(() => notify({ phase: 'error', error: 'Transcription utility process exited' }))
    expect(useAudioCaptureStore.getState().transcriptionError).toContain('exited')
    act(() => notify({ phase: 'running', error: null }))
    expect(useAudioCaptureStore.getState().transcriptionError).toBeNull()
  })

  it('ignores a stale start failure after capture is turned off', async () => {
    let settleStart!: (value: { success: boolean; error?: { message: string } }) => void
    start.mockImplementation(
      () =>
        new Promise((resolve) => {
          settleStart = resolve
        })
    )
    renderHook(() => useLiveTranscription())
    await act(async () => {
      useSettingsStore.setState({ audioCaptureEnabled: true })
    })
    await waitFor(() => expect(start).toHaveBeenCalled())
    await act(async () => {
      useSettingsStore.setState({ audioCaptureEnabled: false })
    })
    await act(async () => {
      settleStart({
        success: false,
        error: { message: 'late onnxruntime failure' }
      })
    })
    expect(useAudioCaptureStore.getState().transcriptionError).toBeNull()
  })
})
