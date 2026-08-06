/**
 * @jest-environment jsdom
 */
import React, { useState } from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

jest.mock('@phosphor-icons/react', () => {
  const Icon = (): null => null
  return {
    ArrowsClockwise: Icon,
    Trash: Icon,
    FileText: Icon,
    Warning: Icon
  }
})

jest.mock('../../src/renderer/src/diagnostics/log', () => ({
  logPanelError: jest.fn(),
  openLogsFolder: jest.fn(async () => true),
  exportDiagnostics: jest.fn(),
  diagLog: {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn()
  }
}))

import { PanelErrorBoundary } from '../../src/renderer/src/components/ui/PanelErrorBoundary'
import { ToastProvider } from '../../src/renderer/src/components/ui/Toast'
import { logPanelError, openLogsFolder } from '../../src/renderer/src/diagnostics/log'

function Boom({ shouldThrow }: { shouldThrow: boolean }): React.JSX.Element {
  if (shouldThrow) {
    throw new Error('boom-panel')
  }
  return <div data-testid="safe-child">ok</div>
}

function ControlledBoom(): React.JSX.Element {
  const [shouldThrow, setShouldThrow] = useState(true)
  return (
    <div>
      <button type="button" data-testid="disarm" onClick={() => setShouldThrow(false)}>
        Disarm
      </button>
      <PanelErrorBoundary area="editors">
        <Boom shouldThrow={shouldThrow} />
      </PanelErrorBoundary>
    </div>
  )
}

describe('PanelErrorBoundary', () => {
  let container: HTMLDivElement
  let root: Root
  let consoleErrorSpy: jest.SpyInstance

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    consoleErrorSpy.mockRestore()
  })

  it('renders fallback when a child throws', () => {
    act(() => {
      root.render(
        <ToastProvider>
          <PanelErrorBoundary area="media">
            <Boom shouldThrow />
          </PanelErrorBoundary>
        </ToastProvider>
      )
    })

    expect(container.querySelector('[data-testid="panel-error-fallback"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="safe-child"]')).toBeNull()
    expect(container.textContent).toContain('Media panel error')
    expect(container.textContent).toContain('boom-panel')
  })

  it('Retry remounts children after clearing the error', () => {
    act(() => {
      root.render(
        <ToastProvider>
          <ControlledBoom />
        </ToastProvider>
      )
    })

    expect(container.querySelector('[data-testid="panel-error-fallback"]')).not.toBeNull()

    act(() => {
      container.querySelector<HTMLButtonElement>('[data-testid="disarm"]')?.click()
    })

    act(() => {
      container.querySelector<HTMLButtonElement>('[data-testid="panel-error-retry"]')?.click()
    })

    expect(container.querySelector('[data-testid="panel-error-fallback"]')).toBeNull()
    expect(container.querySelector('[data-testid="safe-child"]')?.textContent).toBe('ok')
  })

  it('output variant shows minimal waiting fallback', () => {
    act(() => {
      root.render(
        <PanelErrorBoundary area="displays" variant="output">
          <Boom shouldThrow />
        </PanelErrorBoundary>
      )
    })

    expect(container.querySelector('[data-testid="output-error-fallback"]')).not.toBeNull()
    expect(container.textContent).toContain('Output error - waiting for next update')
  })

  it('logs structured errors by default and Open logs calls diagnostics', () => {
    ;(logPanelError as jest.Mock).mockClear()
    ;(openLogsFolder as jest.Mock).mockClear()

    act(() => {
      root.render(
        <ToastProvider>
          <PanelErrorBoundary area="media">
            <Boom shouldThrow />
          </PanelErrorBoundary>
        </ToastProvider>
      )
    })

    expect(logPanelError).toHaveBeenCalled()
    const openBtn = container.querySelector<HTMLButtonElement>(
      '[data-testid="panel-error-open-logs"]'
    )
    expect(openBtn).not.toBeNull()
    act(() => {
      openBtn?.click()
    })
    expect(openLogsFolder).toHaveBeenCalled()
  })

  it('clears error when resetKey changes', () => {
    act(() => {
      root.render(
        <ToastProvider>
          <PanelErrorBoundary area="displays" resetKey="a">
            <Boom shouldThrow />
          </PanelErrorBoundary>
        </ToastProvider>
      )
    })

    expect(container.querySelector('[data-testid="panel-error-fallback"]')).not.toBeNull()

    act(() => {
      root.render(
        <ToastProvider>
          <PanelErrorBoundary area="displays" resetKey="b">
            <Boom shouldThrow={false} />
          </PanelErrorBoundary>
        </ToastProvider>
      )
    })

    expect(container.querySelector('[data-testid="panel-error-fallback"]')).toBeNull()
    expect(container.querySelector('[data-testid="safe-child"]')?.textContent).toBe('ok')
  })
})
