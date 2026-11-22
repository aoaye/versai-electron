/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { OutputManager } from '../../../src/renderer/src/components/workspace/OutputManager'
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

describe('OutputManager drawer polish (UI-17)', () => {
  beforeEach(() => {
    ;(window as unknown as { api: unknown }).api = {
      display: {
        getScreens: jest.fn().mockResolvedValue({ success: true, data: [] }),
        onDisplaysChanged: jest.fn(() => () => undefined)
      },
      ndi: {
        getStatus: jest.fn().mockResolvedValue({
          success: true,
          data: { phase: 'stopped', running: false }
        }),
        onStatusChanged: jest.fn(() => () => undefined)
      }
    }
    useSettingsStore.setState({
      outputs: {
        audience: {
          id: 'audience',
          enabled: true,
          backgroundMode: 'theme',
          translationDisplay: 'primary'
        },
        stage: {
          id: 'stage',
          enabled: false,
          backgroundMode: 'black',
          translationDisplay: 'primary'
        },
        stream: {
          id: 'stream',
          enabled: false,
          backgroundMode: 'black',
          translationDisplay: 'primary'
        }
      },
      ndi: { enabled: false, sourceName: 'VersAI Stream' }
    })
  })

  it('uses text-2xs, omits redundant Show routing / Hide labels, and exposes aria-expanded', async () => {
    const user = userEvent.setup()
    const { container } = render(
      <ToastProvider>
        <OutputManager />
      </ToastProvider>
    )

    const toggle = screen.getByRole('button', { name: /Outputs/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveAttribute('aria-controls', 'output-routing-drawer')
    expect(screen.queryByText(/Show routing/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/^Hide$/i)).not.toBeInTheDocument()
    expect(container.querySelector('.text-\\[8px\\]')).toBeNull()

    await user.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(document.getElementById('output-routing-drawer')).toBeInTheDocument()
    expect(screen.queryByText(/Show routing/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/^Hide$/i)).not.toBeInTheDocument()
    expect(container.querySelector('.text-\\[8px\\]')).toBeNull()
    expect(screen.getByText('Audience display')).toHaveClass('text-2xs')
  })
})
