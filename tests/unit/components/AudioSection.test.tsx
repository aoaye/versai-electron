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
      customHotwords: '',
      voiceNavigationCuesEnabled: true,
      lyricTrackingEnabled: true,
      automationLevel: 'suggestions_only',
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

  it('renders 4-tier quality selector without raw ML model names in tier labels', () => {
    const { container } = render(<AudioSection matchingIds={null} />)
    expect(container.textContent).not.toMatch(/\bVRS-\d+\b/i)
    const select = screen.getByTestId('live-transcription-backend-select')
    expect(select).toHaveTextContent('Basic (built in)')
    expect(screen.getByTestId('spoken-language-select')).toHaveTextContent('English')
    expect(select).not.toHaveTextContent(/Whisper|Zipformer|Moonshine|Nemotron|Parakeet|Qwen/i)
    expect(screen.getByText(/Zipformer English/)).not.toBeVisible()
    fireEvent.click(screen.getByText('Speech model details'))
    expect(screen.getByText(/Zipformer English/)).toBeVisible()
    expect(screen.getByTestId('live-retrieval-quality-select')).toHaveTextContent(
      'Balanced — Instant Offline (Bundled)'
    )
  })

  it('requires explicit consent before downloading Standard pack and reverts cleanly on Cancel', async () => {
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
      const option = await screen.findByRole('option', { name: /^Standard / })
      fireEvent.keyDown(option, { key: 'Enter' })

      // Consent modal opens with exact MiB size; cancelling leaves tier unchanged with 0 downloads
      expect(
        await screen.findByRole('button', { name: 'Download & Enable (632 MiB)' })
      ).toBeInTheDocument()
      expect(installPack).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(updateSettings).not.toHaveBeenCalled()

      // Re-select Standard and confirm download: handles offline error, then succeeds on retry
      fireEvent.keyDown(screen.getByTestId('live-transcription-backend-select'), {
        key: 'ArrowDown'
      })
      fireEvent.keyDown(await screen.findByRole('option', { name: /^Standard / }), {
        key: 'Enter'
      })
      const download = await screen.findByRole('button', { name: 'Download & Enable (632 MiB)' })
      fireEvent.click(download)
      expect(await screen.findByText('Offline')).toHaveAttribute('role', 'alert')
      expect(updateSettings).not.toHaveBeenCalled()
      fireEvent.click(await screen.findByRole('button', { name: 'Download & Enable (632 MiB)' }))
      await waitFor(() =>
        expect(updateSettings).toHaveBeenCalledWith({
          performanceMode: 'standard',
          spokenLanguage: { mode: 'fixed', language: 'en' }
        })
      )
    } finally {
      Object.assign(window, { api })
    }
  })

  it('downloads both required packs sequentially for Ultra tier with combined MiB consent', async () => {
    const nemotron = { id: 'nemotron-en', installed: false, bytes: 661919416, progress: null }
    const parakeet = { id: 'parakeet-tdt-en', installed: false, bytes: 661288526, progress: null }
    const installPack = jest
      .fn()
      .mockResolvedValueOnce({
        success: true,
        data: [{ ...nemotron, installed: true }, parakeet]
      })
      .mockResolvedValueOnce({
        success: true,
        data: [
          { ...nemotron, installed: true },
          { ...parakeet, installed: true }
        ]
      })
    const api = window.api
    Object.assign(window, {
      api: {
        ...api,
        transcription: {
          ...api?.transcription,
          listPacks: async () => ({ success: true, data: [nemotron, parakeet] }),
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
      const option = await screen.findByRole('option', {
        name: /^Ultra /
      })
      fireEvent.keyDown(option, { key: 'Enter' })
      expect(await screen.findByText(/CC-BY-4\.0/i)).toBeInTheDocument()
      const download = await screen.findByRole('button', { name: 'Download & Enable (1262 MiB)' })
      fireEvent.click(download)
      await waitFor(() =>
        expect(installPack.mock.calls.map((c) => c[0])).toEqual(['nemotron-en', 'parakeet-tdt-en'])
      )
      await waitFor(() =>
        expect(updateSettings).toHaveBeenCalledWith({
          performanceMode: 'ultra',
          spokenLanguage: { mode: 'fixed', language: 'en' }
        })
      )
    } finally {
      Object.assign(window, { api })
    }
  })

  it('does not bypass download consent or save tier when listPacks fails', async () => {
    const api = window.api
    Object.assign(window, {
      api: {
        ...api,
        transcription: {
          ...api?.transcription,
          listPacks: async () => ({ success: false, error: { message: 'Pack index unreachable' } })
        }
      }
    })
    Element.prototype.scrollIntoView ??= jest.fn()
    try {
      render(<AudioSection matchingIds={null} />)
      expect(await screen.findByText('Pack index unreachable')).toBeInTheDocument()
      fireEvent.keyDown(screen.getByTestId('live-transcription-backend-select'), {
        key: 'ArrowDown'
      })
      const option = await screen.findByRole('option', { name: /^High / })
      fireEvent.keyDown(option, { key: 'Enter' })
      await waitFor(() =>
        expect(screen.getByText('Pack index unreachable')).toHaveAttribute('role', 'alert')
      )
      expect(updateSettings).not.toHaveBeenCalled()
    } finally {
      Object.assign(window, { api })
    }
  })

  it('auto-upgrades Basic to Standard with consent on non-English selection and notes English-only High boost', async () => {
    const nemotronMulti = {
      id: 'nemotron-multi' as const,
      installed: false,
      bytes: 682622976,
      progress: null
    }
    const api = window.api
    Object.assign(window, {
      api: {
        ...api,
        transcription: {
          ...api?.transcription,
          listPacks: async () => ({ success: true, data: [nemotronMulti] }),
          installPack: jest.fn(async () => ({
            success: true,
            data: [{ ...nemotronMulti, installed: true }]
          }))
        }
      }
    })
    Element.prototype.scrollIntoView ??= jest.fn()
    try {
      render(<AudioSection matchingIds={null} />)
      fireEvent.keyDown(screen.getByTestId('spoken-language-select'), { key: 'ArrowDown' })
      const spanish = await screen.findByRole('option', { name: 'Spanish' })
      fireEvent.keyDown(spanish, { key: 'Enter' })
      expect(await screen.findByText('Enable Standard')).toBeInTheDocument()
      expect(
        await screen.findByRole('button', { name: 'Download & Enable (651 MiB)' })
      ).toBeInTheDocument()
      expect(updateSettings).not.toHaveBeenCalled()

      useSettingsStore.setState({
        performanceMode: 'high',
        spokenLanguage: { mode: 'fixed', language: 'es' }
      })
      expect(
        await screen.findByText(/Streaming is the only mode for this language/i)
      ).toBeInTheDocument()
    } finally {
      useSettingsStore.setState({
        performanceMode: 'basic',
        spokenLanguage: { mode: 'fixed', language: 'en' }
      })
      Object.assign(window, { api })
    }
  })

  it('does not save Ultra on partial 2-pack download failure and updates remaining MiB for retry', async () => {
    const nemotron = {
      id: 'nemotron-en' as const,
      installed: false,
      bytes: 661919416,
      progress: null
    }
    const parakeet = {
      id: 'parakeet-tdt-en' as const,
      installed: false,
      bytes: 661288526,
      progress: null
    }
    let currentPacks = [nemotron, parakeet]
    const installPack = jest
      .fn()
      .mockImplementationOnce(async () => {
        currentPacks = [{ ...nemotron, installed: true }, parakeet]
        return { success: true, data: currentPacks }
      })
      .mockResolvedValueOnce({
        success: false,
        error: { message: 'Second pack timed out' }
      })
    const api = window.api
    Object.assign(window, {
      api: {
        ...api,
        transcription: {
          ...api?.transcription,
          listPacks: async () => ({ success: true, data: currentPacks }),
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
      const option = await screen.findByRole('option', {
        name: /^Ultra /
      })
      fireEvent.keyDown(option, { key: 'Enter' })
      fireEvent.click(await screen.findByRole('button', { name: 'Download & Enable (1262 MiB)' }))
      expect(await screen.findByText('Second pack timed out')).toBeInTheDocument()
      expect(
        await screen.findByRole('button', { name: 'Download & Enable (631 MiB)' })
      ).toBeInTheDocument()
      expect(updateSettings).not.toHaveBeenCalled()
    } finally {
      Object.assign(window, { api })
    }
  })

  it('keeps multi-pack Ultra progress at 50% (not 100%) when starting pack 2', async () => {
    const nemotron = {
      id: 'nemotron-en' as const,
      installed: false,
      bytes: 661919416,
      progress: null
    }
    const parakeet = {
      id: 'parakeet-tdt-en' as const,
      installed: false,
      bytes: 661288526,
      progress: null
    }
    let resolveSecond: (value: unknown) => void = () => undefined
    const secondPromise = new Promise((resolve) => {
      resolveSecond = resolve
    })
    const installPack = jest
      .fn()
      .mockResolvedValueOnce({
        success: true,
        data: [{ ...nemotron, installed: true }, parakeet]
      })
      .mockImplementationOnce(() => secondPromise)
    const api = window.api
    Object.assign(window, {
      api: {
        ...api,
        transcription: {
          ...api?.transcription,
          listPacks: async () => ({ success: true, data: [nemotron, parakeet] }),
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
      const option = await screen.findByRole('option', {
        name: /^Ultra /
      })
      fireEvent.keyDown(option, { key: 'Enter' })
      fireEvent.click(await screen.findByRole('button', { name: 'Download & Enable (1262 MiB)' }))
      expect(await screen.findByRole('button', { name: 'Downloading 50%' })).toBeInTheDocument()
      resolveSecond({
        success: true,
        data: [
          { ...nemotron, installed: true },
          { ...parakeet, installed: true }
        ]
      })
      await waitFor(() =>
        expect(updateSettings).toHaveBeenCalledWith({
          performanceMode: 'ultra',
          spokenLanguage: { mode: 'fixed', language: 'en' }
        })
      )
    } finally {
      Object.assign(window, { api })
    }
  })

  it('shows accurate inline missing-pack fallback hints and regional subtag display fallback', async () => {
    const nemotronEn = {
      id: 'nemotron-en' as const,
      installed: true,
      bytes: 661919416,
      progress: null
    }
    const parakeet = {
      id: 'parakeet-tdt-en' as const,
      installed: false,
      bytes: 661288526,
      progress: null
    }
    const nemotronMulti = {
      id: 'nemotron-multi' as const,
      installed: false,
      bytes: 682622976,
      progress: null
    }
    const api = window.api
    Object.assign(window, {
      api: {
        ...api,
        transcription: {
          ...api?.transcription,
          listPacks: async () => ({ success: true, data: [nemotronEn, parakeet, nemotronMulti] })
        }
      }
    })
    try {
      useSettingsStore.setState({
        performanceMode: 'ultra',
        spokenLanguage: { mode: 'fixed', language: 'fr' }
      })
      const { unmount } = render(<AudioSection matchingIds={null} />)
      expect(
        await screen.findByText(
          'Download required before starting live transcription in this language.'
        )
      ).toBeInTheDocument()
      unmount()

      useSettingsStore.setState({
        performanceMode: 'ultra',
        spokenLanguage: { mode: 'fixed', language: 'en-GB' }
      })
      Object.assign(window, {
        api: {
          ...api,
          transcription: {
            ...api?.transcription,
            listPacks: async () => ({
              success: true,
              data: [
                { ...nemotronEn, installed: false },
                { ...parakeet, installed: true },
                nemotronMulti
              ]
            })
          }
        }
      })
      render(<AudioSection matchingIds={null} />)
      await waitFor(() =>
        expect(screen.getByTestId('spoken-language-select')).toHaveTextContent('English')
      )
      expect(await screen.findByText('Fallback — High (Parakeet TDT English).')).toBeInTheDocument()
    } finally {
      useSettingsStore.setState({
        performanceMode: 'basic',
        spokenLanguage: { mode: 'fixed', language: 'en' }
      })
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
        activeModelId: 'balanced-arctic-embed-s',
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
      screen.getByRole('button', { name: 'Transcription mode information' })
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

  it('accepts chips, keeps multiple aliases and respects composition', () => {
    updateSettings.mockImplementation(async (patch) => {
      useSettingsStore.setState(patch)
    })
    render(<AudioSection matchingIds={new Set(['live-custom-hotwords'])} />)
    const input = screen.getByTestId('live-custom-hotwords-input')
    fireEvent.change(input, { target: { value: 'Pastor Chris' } })
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(updateSettings).not.toHaveBeenCalled()
    fireEvent.keyDown(input, { key: ',' })
    fireEvent.change(input, { target: { value: 'Assembly = a sembly, ass embly' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(updateSettings).toHaveBeenLastCalledWith({
      customHotwords: 'Pastor Chris\nAssembly = a sembly, ass embly'
    })
    fireEvent.click(screen.getByRole('button', { name: 'Remove Pastor Chris' }))
    expect(updateSettings).toHaveBeenLastCalledWith({
      customHotwords: 'Assembly = a sembly, ass embly'
    })
  })
  it('shows tracking independently from diagnostics and protects blocked automation choices', async () => {
    Element.prototype.scrollIntoView ??= jest.fn()
    useSettingsStore.setState({ automationLevel: 'auto_display_scripture' })
    render(<AudioSection matchingIds={new Set(['live-lyric-tracking', 'scripture-automation'])} />)
    fireEvent.click(screen.getByTestId('live-lyric-tracking-toggle'))
    expect(updateSettings).toHaveBeenCalledWith({ lyricTrackingEnabled: false })
    fireEvent.keyDown(screen.getByTestId('scripture-automation-select'), { key: 'ArrowDown' })
    for (const name of ['Auto-stage to Preview', 'Auto-Live'])
      expect(await screen.findByRole('option', { name })).toHaveAttribute('aria-disabled', 'true')
    fireEvent.keyDown(await screen.findByRole('option', { name: 'Suggestions only' }), {
      key: 'Enter'
    })
    expect(updateSettings).toHaveBeenCalledWith({ automationLevel: 'suggestions_only' })
  })

  it('edits, saves, counts, and clears custom hotwords in the AI section', () => {
    render(<AudioSection matchingIds={new Set(['live-custom-hotwords'])} />)
    const input = screen.getByTestId('live-custom-hotwords-input') as HTMLTextAreaElement
    expect(screen.getByTestId('live-custom-hotwords-count')).toHaveTextContent('0 / 100')

    fireEvent.change(input, {
      target: { value: 'Livingstone Church = living stone church\nPastor Adeyemi' }
    })
    expect(screen.getByTestId('live-custom-hotwords-count')).toHaveTextContent('2 / 100')

    fireEvent.click(screen.getByTestId('live-custom-hotwords-save'))
    expect(updateSettings).toHaveBeenCalledWith({
      customHotwords: 'Livingstone Church = living stone church\nPastor Adeyemi'
    })

    act(() => {
      useSettingsStore.setState({
        customHotwords: 'Livingstone Church = living stone church\nPastor Adeyemi'
      })
    })
    fireEvent.click(screen.getByTestId('live-custom-hotwords-clear'))
    expect(updateSettings).toHaveBeenCalledWith({ customHotwords: '' })
  })

  it('protects unsaved custom hotwords above the limit, then commits corrected input on blur', () => {
    updateSettings.mockClear()
    const overLimit = Array.from({ length: 103 }, (_, i) => `Term ${i + 1}`).join('\n')
    render(<AudioSection matchingIds={new Set(['live-custom-hotwords'])} />)
    const input = screen.getByTestId('live-custom-hotwords-input') as HTMLTextAreaElement
    fireEvent.change(input, { target: { value: overLimit } })
    expect(screen.getByText(/3 extra entries over the 100-entry limit/i)).toBeInTheDocument()
    fireEvent.blur(input)
    expect(updateSettings).not.toHaveBeenCalled()
    fireEvent.change(input, { target: { value: 'Choir' } })
    fireEvent.blur(input)
    expect(updateSettings).toHaveBeenCalledWith({ customHotwords: 'Choir' })
  })

  it('renders scripture verse follow-along mode selector defaulting to off and persists changes', async () => {
    Element.prototype.scrollIntoView ??= jest.fn()
    render(<AudioSection matchingIds={new Set(['scripture-follow-along-mode'])} />)
    const trigger = screen.getByTestId('scripture-follow-along-mode-select')
    expect(trigger).toHaveTextContent('Off — No verse follow-along')

    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    const preStageOption = await screen.findByRole('option', { name: /Pre-stage/i })
    fireEvent.keyDown(preStageOption, { key: 'Enter' })
    expect(updateSettings).toHaveBeenCalledWith({ scriptureFollowAlongMode: 'pre-stage' })
  })

  it('warns that a failed voice stop may not survive restart', async () => {
    updateSettings.mockRejectedValueOnce(new Error('disk'))
    render(<AudioSection matchingIds={new Set(['voice-navigation-cues'])} />)
    fireEvent.click(screen.getByTestId('voice-navigation-cues-toggle'))
    expect(await screen.findByRole('alert')).toHaveTextContent(/may turn back on after restart/)
  })

  it('renders voice navigation cues toggle defaulting to on and updates settings', async () => {
    render(<AudioSection matchingIds={new Set(['voice-navigation-cues'])} />)
    const toggle = screen.getByTestId('voice-navigation-cues-toggle')
    expect(toggle).toHaveAttribute('data-state', 'checked')
    fireEvent.click(toggle)
    expect(updateSettings).toHaveBeenCalledWith({ voiceNavigationCuesEnabled: false })
    await waitFor(() => expect(toggle).not.toBeDisabled())
  })

  it('renders inference acceleration selector defaulting to auto and persists cpu override', async () => {
    Element.prototype.scrollIntoView ??= jest.fn()
    useSettingsStore.setState({ inferenceDevicePreference: 'auto' })
    render(<AudioSection matchingIds={new Set(['inference-device-preference'])} />)
    const trigger = screen.getByTestId('inference-device-preference-select')
    expect(trigger).toHaveTextContent(/Auto/i)

    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    const cpuOption = await screen.findByRole('option', { name: /CPU only/i })
    fireEvent.keyDown(cpuOption, { key: 'Enter' })
    expect(updateSettings).toHaveBeenCalledWith({ inferenceDevicePreference: 'cpu' })
  })
})
