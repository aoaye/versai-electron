import userEvent from '@testing-library/user-event'
import { fireEvent, render, screen } from '@testing-library/react'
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
})
