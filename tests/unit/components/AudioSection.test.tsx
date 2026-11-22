/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AudioSection } from '../../../src/renderer/src/components/settings/sections/AudioSection'
import { useAudioCaptureStore } from '../../../src/renderer/src/stores/audioCaptureStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

describe('AudioSection', () => {
  const updateSettings = jest.fn()

  beforeEach(() => {
    updateSettings.mockReset()
    updateSettings.mockResolvedValue(undefined)
    useSettingsStore.setState({
      audioCaptureEnabled: false,
      audioInputDeviceId: '',
      audioProcessingEnabled: true,
      audioVadEnabled: true,
      audioVadSensitivity: 0.35,
      liveTranscriptVisible: true,
      updateSettings
    })
    useAudioCaptureStore.setState({
      devices: [{ deviceId: 'mic-1', label: 'Pulpit', groupId: 'g1' }],
      levelRms: 0.25,
      isCapturing: false,
      permission: 'unknown',
      error: null
    })
  })

  it('lets the operator enable capture without requiring a model install', () => {
    render(<AudioSection matchingIds={null} />)
    fireEvent.click(screen.getByTestId('live-audio-capture-toggle'))
    expect(updateSettings).toHaveBeenCalledWith({ audioCaptureEnabled: true })
  })

  it('lets the operator restore the live transcript panel without stopping capture', () => {
    useSettingsStore.setState({ liveTranscriptVisible: false })
    render(<AudioSection matchingIds={null} />)
    fireEvent.click(screen.getByTestId('live-transcript-visible-toggle'))
    expect(updateSettings).toHaveBeenCalledWith({ liveTranscriptVisible: true })
  })

  it('can disable microphone processing for a clean mixer feed', () => {
    render(<AudioSection matchingIds={null} />)
    fireEvent.click(screen.getByTestId('live-audio-processing-toggle'))
    expect(updateSettings).toHaveBeenCalledWith({ audioProcessingEnabled: false })
  })

  it('lets the operator toggle VAD and change sensitivity without recompiling', () => {
    render(<AudioSection matchingIds={null} />)
    fireEvent.click(screen.getByTestId('live-audio-vad-toggle'))
    expect(updateSettings).toHaveBeenCalledWith({ audioVadEnabled: false })

    fireEvent.change(screen.getByTestId('live-audio-vad-sensitivity'), {
      target: { value: '0.7' }
    })
    expect(updateSettings).toHaveBeenCalledWith({ audioVadSensitivity: 0.7 })
    expect(screen.getByTestId('live-audio-vad-sensitivity-value')).toHaveTextContent('35%')
  })

  it('shows a denied-permission error and an idle meter when capture is off', () => {
    useAudioCaptureStore.setState({ permission: 'denied', error: 'Microphone access was denied.' })
    render(<AudioSection matchingIds={null} />)
    expect(screen.getByTestId('live-audio-error')).toHaveTextContent(
      'Microphone access was denied.'
    )
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '0')
  })

  it('shows a failed meter state when enable stays on after denial', () => {
    useSettingsStore.setState({ audioCaptureEnabled: true })
    useAudioCaptureStore.setState({
      permission: 'denied',
      isCapturing: false,
      error: 'Microphone access was denied. Allow it in system settings to capture live audio.'
    })
    render(<AudioSection matchingIds={null} />)
    expect(screen.getByTestId('live-audio-error')).toBeInTheDocument()
    expect(screen.getByText(/Microphone is not capturing/)).toBeInTheDocument()
    expect(screen.queryByText(/Waiting for the microphone/)).toBeNull()
  })

  it('does not keep a denial alert after the error is cleared', () => {
    useAudioCaptureStore.setState({ permission: 'denied', error: null })
    render(<AudioSection matchingIds={null} />)
    expect(screen.queryByTestId('live-audio-error')).toBeNull()
  })

  it('keeps a saved device selectable before names are available', () => {
    useSettingsStore.setState({ audioInputDeviceId: 'mic-1' })
    useAudioCaptureStore.setState({ devices: [] })
    render(<AudioSection matchingIds={null} />)
    expect(screen.getByTestId('live-audio-device-select')).toHaveTextContent('Saved microphone')
  })

  it('shows live level when capture is running', () => {
    useSettingsStore.setState({ audioCaptureEnabled: true })
    useAudioCaptureStore.setState({ isCapturing: true, levelRms: 0.5, permission: 'granted' })
    render(<AudioSection matchingIds={null} />)
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '50')
    expect(screen.getByTestId('live-audio-device-select')).toBeInTheDocument()
  })

  it('does not expose internal VRS ticket IDs in Automation level copy', () => {
    const { container } = render(<AudioSection matchingIds={null} />)
    expect(container.textContent).not.toMatch(/\bVRS-\d+\b/i)
    expect(screen.getByTestId('live-transcription-backend-select')).toHaveTextContent(
      'Streaming Zipformer (fast)'
    )
    expect(screen.queryByText(/Whisper tiny\.en/i)).not.toBeInTheDocument()
    expect(screen.getByTestId('live-retrieval-quality-select')).toHaveTextContent(
      'Balanced — Instant Offline (Bundled)'
    )
  })

  it('renders Download button for uninstalled Accurate retrieval tier and surfaces install error', async () => {
    const installModel = jest.fn(async () => ({
      success: false,
      error: { message: 'Network offline' }
    }))
    const listModels = jest.fn(async () => ({
      success: true,
      data: {
        desiredTier: 'accurate',
        activeModelId: 'balanced-bge-small-en',
        models: [
          {
            phase: 'not_installed',
            modelInstalled: false,
            artifactsInstalled: [],
            indexReady: false,
            isActive: false,
            isDesired: true,
            manifest: {
              id: 'accurate-embeddinggemma-300m',
              tier: 'accurate',
              displayName: 'Accurate (EmbeddingGemma)',
              hfModelId: 'onnx-community/embeddinggemma-300m-ONNX',
              embeddingDimension: 768
            }
          }
        ]
      }
    }))
    ;(window as unknown as { api: unknown }).api = {
      ...((window as unknown as { api?: Record<string, unknown> }).api ?? {}),
      retrieval: { listModels, installModel, setDesiredTier: jest.fn() }
    }

    render(<AudioSection matchingIds={null} />)
    const downloadBtn = await screen.findByTestId('live-retrieval-quality-download')
    fireEvent.click(downloadBtn)

    await waitFor(() => {
      expect(installModel).toHaveBeenCalledWith('accurate-embeddinggemma-300m')
      expect(screen.getByTestId('live-retrieval-quality-error')).toHaveTextContent(
        'Network offline'
      )
    })
  })

  it('hides Input channel selector for mono devices and shows it for stereo/interpreter devices', () => {
    useSettingsStore.setState({ audioInputDeviceId: 'mono-mic', audioChannelMode: 'mono-mix' })
    useAudioCaptureStore.setState({
      devices: [
        {
          deviceId: 'mono-mic',
          label: 'USB Mono Mic',
          groupId: 'g1',
          topology: { channelCount: 1 } as never
        }
      ]
    })
    const { rerender } = render(<AudioSection matchingIds={null} />)
    expect(screen.queryByTestId('live-audio-channel-mode-select')).toBeNull()

    useSettingsStore.setState({ audioInputDeviceId: 'stereo-mixer', audioChannelMode: 'mono-mix' })
    useAudioCaptureStore.setState({
      devices: [
        {
          deviceId: 'stereo-mixer',
          label: 'USB Stereo Mixer',
          groupId: 'g2',
          topology: { channelCount: 2 } as never
        }
      ]
    })
    rerender(<AudioSection matchingIds={null} />)
    expect(screen.getByTestId('live-audio-channel-mode-select')).toHaveTextContent(
      'All Channels (Standard)'
    )
  })

  it('aligns toggle rows full-width without max-w-lg and renders InfoTooltips for technical controls (UI-20)', () => {
    const { container } = render(<AudioSection matchingIds={null} />)
    expect(container.querySelector('.max-w-lg')).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Live transcription backend information' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Scripture search quality information' })
    ).toBeInTheDocument()
  })
})
