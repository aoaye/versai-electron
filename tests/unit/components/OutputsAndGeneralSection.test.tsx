import userEvent from '@testing-library/user-event'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import { OutputsSection } from '../../../src/renderer/src/components/settings/sections/OutputsSection'
import { GeneralSection } from '../../../src/renderer/src/components/settings/sections/GeneralSection'
import { useSettingsStore } from '../../../src/renderer/src/stores'

describe('UI-10 Settings deduplication and formatting', () => {
  beforeEach(() => {
    ;(window as unknown as { api: unknown }).api = {
      ndi: {
        getStatus: jest.fn().mockResolvedValue({ success: false }),
        onChanged: jest.fn(() => () => {})
      }
    }
  })

  it('renders only a single set of display assignment controls in OutputsSection', () => {
    render(
      <ToastProvider>
        <OutputsSection matchingIds={null} screens={[]} />
      </ToastProvider>
    )
    expect(screen.getAllByRole('combobox', { name: 'Audience display assignment' })).toHaveLength(1)
    expect(screen.queryByRole('combobox', { name: 'Audience display display' })).toBeNull()
    expect(screen.getAllByRole('combobox', { name: 'Stage confidence assignment' })).toHaveLength(1)
    expect(screen.getAllByRole('combobox', { name: 'Stream capture assignment' })).toHaveLength(1)
    expect(screen.queryByText('Stage operator messages')).toBeNull()
  })

  it('renders Output Aspect Ratio controls (preset + validated Custom W:H) and relocated Default Presentation Font in OutputsSection (UI-23)', async () => {
    const user = userEvent.setup()
    const origUpdateSettings = useSettingsStore.getState().updateSettings
    const origFont = useSettingsStore.getState().defaultPresentationFont
    const origRatio = useSettingsStore.getState().outputAspectRatio
    const updateSettings = jest.fn().mockResolvedValue(undefined)
    useSettingsStore.setState({
      defaultPresentationFont: 'sans',
      outputAspectRatio: '16:9',
      updateSettings
    })

    try {
      render(
        <ToastProvider>
          <OutputsSection matchingIds={null} screens={[]} />
        </ToastProvider>
      )

      expect(screen.getByText('Default Presentation Font')).toBeInTheDocument()
      await user.click(screen.getByRole('radio', { name: 'Serif' }))
      expect(updateSettings).toHaveBeenCalledWith({ defaultPresentationFont: 'serif' })

      await user.click(screen.getByRole('radio', { name: '4:3' }))
      expect(updateSettings).toHaveBeenCalledWith({ outputAspectRatio: '4:3' })

      await user.click(screen.getByRole('radio', { name: 'Custom' }))
      const wInput = screen.getByLabelText('Custom aspect width')
      const hInput = screen.getByLabelText('Custom aspect height')

      fireEvent.change(wInput, { target: { value: '0' } })
      fireEvent.change(hInput, { target: { value: '0' } })
      await user.click(screen.getByRole('button', { name: 'Apply' }))
      expect(screen.getByRole('alert').textContent).toContain(
        'Enter values of 1 or more with an aspect ratio between 1:4 and 6:1.'
      )

      fireEvent.change(wInput, { target: { value: '32' } })
      fireEvent.change(hInput, { target: { value: '9' } })
      await user.click(screen.getByRole('button', { name: 'Apply' }))
      expect(updateSettings).toHaveBeenCalledWith({ outputAspectRatio: '32:9' })
    } finally {
      act(() => {
        useSettingsStore.setState({
          defaultPresentationFont: origFont,
          outputAspectRatio: origRatio,
          updateSettings: origUpdateSettings
        })
      })
    }
  })

  it('hides unwired V1 controls, shows Documents/VersAI default location, and toggles promptBeforeAutoStartService (UI-20)', () => {
    const origUpdateSettings = useSettingsStore.getState().updateSettings
    const updateSettings = jest.fn().mockResolvedValue(undefined)
    useSettingsStore.setState({
      defaultLocation: '',
      promptBeforeAutoStartService: true,
      updateSettings
    })

    try {
      render(
        <ToastProvider>
          <GeneralSection matchingIds={null} onProjectOpenSuccess={jest.fn()} onClose={jest.fn()} />
        </ToastProvider>
      )
      expect(screen.queryByTestId('application-language-select')).toBeNull()
      expect(screen.queryByRole('radiogroup', { name: 'Render performance mode' })).toBeNull()
      expect(screen.getByTestId('default-location-input')).toHaveValue('Documents/VersAI')

      const promptToggle = screen.getByTestId('settings-prompt-auto-start-toggle')
      expect(promptToggle).toHaveAttribute('aria-checked', 'true')
      fireEvent.click(promptToggle)
      expect(updateSettings).toHaveBeenCalledWith({ promptBeforeAutoStartService: false })
    } finally {
      useSettingsStore.setState({ updateSettings: origUpdateSettings })
    }
  })

  it('renders Advanced / Production Mode toggle in GeneralSection defaulting false (UI-19)', () => {
    const origUpdateSettings = useSettingsStore.getState().updateSettings
    const updateSettings = jest.fn().mockResolvedValue(undefined)
    useSettingsStore.setState({ advancedMode: false, updateSettings })

    try {
      render(
        <ToastProvider>
          <GeneralSection matchingIds={null} onProjectOpenSuccess={jest.fn()} onClose={jest.fn()} />
        </ToastProvider>
      )

      const toggle = screen.getByTestId('settings-advanced-mode-toggle')
      expect(toggle).toHaveAttribute('aria-checked', 'false')

      fireEvent.click(toggle)
      expect(updateSettings).toHaveBeenCalledWith({ advancedMode: true })
    } finally {
      useSettingsStore.setState({ updateSettings: origUpdateSettings })
    }
  })

  it('toggles presentationMode between preview-live and direct-live in GeneralSection (CLN-23)', async () => {
    const user = userEvent.setup()
    ;(window as unknown as { api: unknown }).api = {
      settings: { update: jest.fn().mockResolvedValue({ success: true }) }
    }
    useSettingsStore.setState({ presentationMode: 'preview-live' })
    render(
      <ToastProvider>
        <GeneralSection matchingIds={null} onProjectOpenSuccess={jest.fn()} onClose={jest.fn()} />
      </ToastProvider>
    )
    await user.click(screen.getByRole('radio', { name: 'Direct Live' }))
    expect(useSettingsStore.getState().presentationMode).toBe('direct-live')
  })

  it('syncs external outputAspectRatio updates, submits custom ratio on Enter, and snaps preset ratios back cleanly (UI-23)', async () => {
    const { act } = await import('@testing-library/react')
    const user = userEvent.setup()
    ;(window as unknown as { api: unknown }).api = {
      settings: { update: jest.fn().mockResolvedValue({ success: true }) }
    }
    useSettingsStore.setState({ outputAspectRatio: '16:9' })

    render(
      <ToastProvider>
        <OutputsSection matchingIds={null} screens={[]} />
      </ToastProvider>
    )

    // Switch to Custom and validate component >= 1 message and Enter submit
    await user.click(screen.getByRole('radio', { name: 'Custom' }))
    const widthInput = screen.getByLabelText('Custom aspect width')
    const heightInput = screen.getByLabelText('Custom aspect height')

    await user.clear(widthInput)
    await user.type(widthInput, '0.5')
    await user.keyboard('{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter values of 1 or more with an aspect ratio between 1:4 and 6:1.'
    )

    // Submitting a preset ratio like 16:9 in Custom mode returns to the 16:9 preset pill
    await user.clear(widthInput)
    await user.type(widthInput, '16')
    await user.clear(heightInput)
    await user.type(heightInput, '9{Enter}')
    expect(useSettingsStore.getState().outputAspectRatio).toBe('16:9')
    expect(screen.queryByLabelText('Custom aspect width')).toBeNull()
    expect(screen.getByRole('radio', { name: '16:9' })).toHaveAttribute('aria-checked', 'true')

    // External store changes sync into OutputsSection custom inputs and preset state
    act(() => {
      useSettingsStore.setState({ outputAspectRatio: '21:9' })
    })
    expect(screen.getByRole('radio', { name: 'Custom' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText('Custom aspect width')).toHaveValue(21)
    expect(screen.getByLabelText('Custom aspect height')).toHaveValue(9)

    act(() => {
      useSettingsStore.setState({ outputAspectRatio: '4:3' })
    })
    expect(screen.getByRole('radio', { name: '4:3' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByLabelText('Custom aspect width')).toBeNull()
  })

  it('hides deterministic-parser behind Off, shows active GGUF model with Disable, omits Dual-Pass ASR jargon, and separates SettingsGroups (UI-27)', async () => {
    const user = userEvent.setup()
    const activateModel = jest.fn().mockResolvedValue({ success: true })
    const listModels = jest
      .fn()
      .mockResolvedValueOnce({
        success: true,
        data: {
          activeModelId: 'deterministic-parser',
          models: [
            {
              modelId: 'qwen-0.5b',
              runtime: 'llama-cpp-gguf',
              phase: 'installed',
              installed: true,
              isActive: false
            }
          ]
        }
      })
      .mockResolvedValueOnce({
        success: true,
        data: {
          activeModelId: 'qwen-0.5b',
          models: [
            {
              modelId: 'qwen-0.5b',
              runtime: 'llama-cpp-gguf',
              phase: 'active',
              installed: true,
              isActive: true
            }
          ]
        }
      })
      .mockResolvedValueOnce({
        success: true,
        data: {
          activeModelId: 'deterministic-parser',
          models: [
            {
              modelId: 'qwen-0.5b',
              runtime: 'llama-cpp-gguf',
              phase: 'installed',
              installed: true,
              isActive: false
            }
          ]
        }
      })
    ;(window as unknown as { api: unknown }).api = {
      settings: { update: jest.fn().mockResolvedValue({ success: true }) },
      structuredGeneration: {
        listModels,
        activateModel,
        onInstallProgress: jest.fn(() => jest.fn())
      }
    }

    const firstRender = render(
      <ToastProvider>
        <GeneralSection matchingIds={null} onProjectOpenSuccess={jest.fn()} onClose={jest.fn()} />
      </ToastProvider>
    )

    expect(await screen.findByText('Off')).toBeInTheDocument()
    expect(screen.queryByText('deterministic-parser')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Disable' })).toBeNull()

    // Preferred Startup Behavior and Presentation Mode live in separate SettingsGroups
    const startupGroup = screen
      .getByText('Preferred Startup Behavior')
      .closest('div.empty\\:hidden')
    const presentationGroup = screen.getByText('Presentation Mode').closest('div.empty\\:hidden')
    expect(startupGroup).not.toBeNull()
    expect(presentationGroup).not.toBeNull()
    expect(startupGroup).not.toBe(presentationGroup)

    const perfTooltipBtn = screen.getByRole('button', {
      name: 'System Performance Mode information'
    })
    await user.hover(perfTooltipBtn)
    const tooltip = screen.getByRole('tooltip')
    expect(tooltip).toHaveTextContent(/prioritizes speech accuracy/i)
    expect(tooltip).not.toHaveTextContent(/polish/i)
    expect(tooltip.textContent).not.toMatch(/Dual-Pass ASR/i)

    // When filtered to a single row, SettingsGroup hides unrelated groups
    firstRender.rerender(
      <ToastProvider>
        <GeneralSection
          matchingIds={new Set(['advanced-mode'])}
          onProjectOpenSuccess={jest.fn()}
          onClose={jest.fn()}
        />
      </ToastProvider>
    )
    expect(screen.getByTestId('settings-advanced-mode-toggle')).toBeInTheDocument()
    expect(screen.queryByText('Local AI Assistant')).toBeNull()
    expect(screen.queryByText('System Performance Mode')).toBeNull()
    firstRender.unmount()

    // Second mount with an active GGUF model renders modelId badge and Disable button
    render(
      <ToastProvider>
        <GeneralSection matchingIds={null} onProjectOpenSuccess={jest.fn()} onClose={jest.fn()} />
      </ToastProvider>
    )
    expect(await screen.findByRole('button', { name: 'Disable' })).toBeInTheDocument()
    expect(screen.getAllByText('qwen-0.5b').length).toBeGreaterThanOrEqual(1)
    await user.click(screen.getByRole('button', { name: 'Disable' }))
    expect(activateModel).toHaveBeenCalledWith('deterministic-parser')
    expect(await screen.findByText('Local AI Assistant disabled.')).toBeInTheDocument()
    expect(screen.queryByText(/Activated deterministic-parser/i)).toBeNull()
    expect(await screen.findByText('Off')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Disable' })).toBeNull()
  })

  it('keeps Display Templates visible when search matchingIds isolates display-templates (UI-27)', () => {
    render(
      <ToastProvider>
        <OutputsSection matchingIds={new Set(['display-templates'])} screens={[]} />
      </ToastProvider>
    )

    expect(screen.getByText('Display templates')).toBeInTheDocument()
    expect(screen.queryByText('Display Routing')).toBeNull()
  })
})
