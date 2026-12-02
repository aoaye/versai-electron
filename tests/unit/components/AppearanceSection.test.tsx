/** @jest-environment jsdom */
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import { AppearanceSection } from '../../../src/renderer/src/components/settings/sections/AppearanceSection'
import { useSettingsStore } from '../../../src/renderer/src/stores'

describe('AppearanceSection (UI-23)', () => {
  let getSettings: jest.Mock

  beforeEach(() => {
    getSettings = jest.fn().mockResolvedValue({ success: false })
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: jest.fn().mockImplementation(() => ({
        matches: false,
        media: '(prefers-color-scheme: dark)',
        onchange: null,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        addListener: jest.fn(),
        removeListener: jest.fn(),
        dispatchEvent: jest.fn()
      }))
    })
    ;(window as unknown as { api: unknown }).api = {
      settings: {
        get: getSettings,
        update: jest.fn().mockResolvedValue({ success: true })
      }
    }
    useSettingsStore.setState({
      theme: 'system',
      churchLogoPath: '',
      outputAspectRatio: '16:9'
    })
  })

  it('renders unified Dark/Light/System theme toggle with icons and updates theme', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <AppearanceSection matchingIds={null} />
      </ToastProvider>
    )
    await waitFor(() => expect(getSettings).toHaveBeenCalled())

    await user.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(useSettingsStore.getState().theme).toBe('dark')

    await user.click(screen.getByRole('radio', { name: 'Light' }))
    expect(useSettingsStore.getState().theme).toBe('light')
  })

  it('fits Church Logo preview proportionally inside 448x200 for standard, square, portrait, and ultrawide ratios and omits Default Presentation Font', async () => {
    const { rerender } = render(
      <ToastProvider>
        <AppearanceSection matchingIds={null} />
      </ToastProvider>
    )
    await waitFor(() => expect(getSettings).toHaveBeenCalled())

    expect(screen.queryByText('Default Presentation Font')).toBeNull()
    const cases: Array<{ setting: string; aspect: string; width: string; height: string }> = [
      { setting: '16:9', aspect: '16 / 9', width: '356px', height: '200px' },
      { setting: '16:10', aspect: '16 / 10', width: '320px', height: '200px' },
      { setting: '4:3', aspect: '4 / 3', width: '267px', height: '200px' },
      { setting: '1:1', aspect: '1 / 1', width: '200px', height: '200px' },
      { setting: '9:16', aspect: '9 / 16', width: '113px', height: '200px' },
      { setting: '32:9', aspect: '32 / 9', width: '448px', height: '126px' }
    ]

    for (const c of cases) {
      act(() => {
        useSettingsStore.setState({ outputAspectRatio: c.setting })
      })
      rerender(
        <ToastProvider>
          <AppearanceSection matchingIds={null} />
        </ToastProvider>
      )
      const box = screen.getByTestId('church-logo-preview')
      expect(box.style.aspectRatio).toBe(c.aspect)
      expect(box.style.width).toBe(c.width)
      expect(box.style.height).toBe(c.height)
    }
  })
})
