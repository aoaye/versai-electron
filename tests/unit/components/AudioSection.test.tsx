/**
 * @jest-environment jsdom
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AudioSection } from '../../../src/renderer/src/components/settings/sections/AudioSection'
import { useAudioCaptureStore } from '../../../src/renderer/src/stores/audioCaptureStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

describe('AudioSection', () => {
  const updateSettings = jest.fn()

  beforeEach(() => {
    updateSettings.mockReset()
    updateSettings.mockResolvedValue(undefined)
    useSettingsStore.setState({
      advancedMode: false,
      audioCaptureEnabled: false,
      audioInputDeviceId: '',
      audioProcessingEnabled: true,
      audioVadEnabled: true,
      audioVadSensitivity: 0.35,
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

  it('can disable microphone processing for a clean mixer feed in Advanced mode', () => {
    useSettingsStore.setState({ advancedMode: true })
    render(<AudioSection matchingIds={null} />)
    fireEvent.click(screen.getByTestId('live-audio-processing-toggle'))
    expect(updateSettings).toHaveBeenCalledWith({ audioProcessingEnabled: false })
  })

  it('lets the operator toggle VAD and change sensitivity in Advanced mode without recompiling', () => {
    useSettingsStore.setState({ advancedMode: true })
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
      'English · Follow performance mode'
    )
    expect(screen.queryByText(/Whisper tiny\.en/i)).not.toBeInTheDocument()
    expect(screen.getByTestId('live-retrieval-quality-select')).toHaveTextContent(
      'Balanced — Instant Offline (Bundled)'
    )
  })

  it('keeps the active model until an operator-approved speech pack download succeeds', async () => {
    const status = { id: 'nemotron-en', installed: false, bytes: 661919416, progress: null }
    const installPack = jest
      .fn()
      .mockResolvedValueOnce({ success: false, error: { message: 'Offline' } })
      .mockResolvedValueOnce({ success: true, data: [{ ...status, installed: true }] })
    const api = window.api
    Object.assign(window, {
      api: {
        ...api,
        transcription: {
          ...api?.transcription,
          listPacks: async () => ({ success: true, data: [status] }),
          installPack
        }
      }
    })
    Element.prototype.scrollIntoView ??= jest.fn()
    try {
      render(<AudioSection matchingIds={null} />)
      fireEvent.keyDown(screen.getByTestId('live-transcription-backend-select'), {
        key: 'ArrowDown'
      })
      const option = await screen.findByRole('option', { name: 'English · Quality (Nemotron)' })
      fireEvent.keyDown(option, { key: 'Enter' })
      const download = await screen.findByRole('button', {
        name: 'Download and use Nemotron English (632 MiB)'
      })
      expect(installPack).not.toHaveBeenCalled()
      fireEvent.click(download)
      expect(await screen.findByRole('alert')).toHaveTextContent('Offline')
      expect(updateSettings).not.toHaveBeenCalled()
      fireEvent.click(download)
      await waitFor(() =>
        expect(updateSettings).toHaveBeenCalledWith({ liveTranscriptionBackend: 'nemotron-en' })
      )
    } finally {
      Object.assign(window, { api })
    }
  })

  it('displays Parakeet TDT download size, CC-BY-4.0 attribution, and pause-finalization note', async () => {
    const status = { id: 'parakeet-tdt-en', installed: false, bytes: 661288526, progress: null }
    const api = window.api
    Object.assign(window, {
      api: {
        ...api,
        transcription: {
          ...api?.transcription,
          listPacks: async () => ({ success: true, data: [status] }),
          installPack: jest.fn()
        }
      }
    })
    Element.prototype.scrollIntoView ??= jest.fn()
    try {
      render(<AudioSection matchingIds={null} />)
      fireEvent.keyDown(screen.getByTestId('live-transcription-backend-select'), {
        key: 'ArrowDown'
      })
      const option = await screen.findByRole('option', {
        name: 'English · High Accuracy (Parakeet TDT)'
      })
      fireEvent.keyDown(option, { key: 'Enter' })
      expect(
        await screen.findByText(/English only, finalizes after each pause/i)
      ).toBeInTheDocument()
      expect(screen.getByText(/CC-BY-4\.0/i)).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Download and use Parakeet TDT English (631 MiB)' })
      ).toBeInTheDocument()
    } finally {
      Object.assign(window, { api })
    }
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
      screen.getByRole('button', { name: 'Live transcription model information' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Scripture search quality information' })
    ).toBeInTheDocument()
  })

  it('omits Show live transcript and locked Automation level, and gates Advanced controls behind advancedMode unless searched (UI-24)', () => {
    const { container, rerender } = render(<AudioSection matchingIds={null} />)

    expect(screen.queryByTestId('live-transcript-visible-toggle')).toBeNull()
    expect(screen.queryByTestId('live-automation-level-select')).toBeNull()
    expect(container.textContent).not.toContain('field calibration')

    // Essential controls remain visible; Advanced controls are hidden when advancedMode is false
    expect(screen.getByTestId('live-audio-capture-toggle')).toBeInTheDocument()
    expect(screen.getByTestId('live-transcription-backend-select')).toBeInTheDocument()
    expect(screen.getByTestId('audio-advanced-mode-hint')).toBeInTheDocument()
    expect(screen.queryByTestId('live-audio-inspect-topology')).toBeNull()
    expect(screen.queryByTestId('live-audio-processing-toggle')).toBeNull()
    expect(screen.queryByTestId('live-audio-vad-toggle')).toBeNull()
    expect(screen.queryByTestId('time-code-ltc-toggle')).toBeNull()

    // Enabling advancedMode exposes Advanced & Production controls
    act(() => {
      useSettingsStore.setState({ advancedMode: true })
    })
    rerender(<AudioSection matchingIds={null} />)
    expect(screen.queryByTestId('audio-advanced-mode-hint')).toBeNull()
    expect(screen.getByText(/Advanced & Production/i)).toBeInTheDocument()
    expect(screen.getByTestId('live-audio-inspect-topology')).toBeInTheDocument()
    expect(screen.getByTestId('live-audio-processing-toggle')).toBeInTheDocument()
    expect(screen.getByTestId('live-audio-vad-toggle')).toBeInTheDocument()
    expect(screen.getByTestId('time-code-ltc-toggle')).toBeInTheDocument()

    // Searching for an advanced row reveals it even when advancedMode is false
    act(() => {
      useSettingsStore.setState({ advancedMode: false })
    })
    rerender(<AudioSection matchingIds={new Set(['live-audio-vad-sensitivity'])} />)
    expect(screen.getByTestId('live-audio-vad-sensitivity')).toBeInTheDocument()
    expect(screen.queryByTestId('live-audio-capture-toggle')).toBeNull()

    rerender(<AudioSection matchingIds={new Set(['live-retrieval-quality'])} />)
    expect(screen.getByTestId('live-retrieval-quality-select')).toBeInTheDocument()
    expect(screen.queryByTestId('live-audio-capture-toggle')).toBeNull()
  })
})
