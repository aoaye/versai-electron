import { act, renderHook } from '@testing-library/react'
import { useAppMenuActions } from '../../../src/renderer/src/hooks/useAppMenuActions'

describe('useAppMenuActions', () => {
  it('registers one onMenuAction listener and dispatches six actions', () => {
    const listeners: Array<(action: string) => void> = []
    const unsubscribe = jest.fn()
    const onMenuAction = jest.fn((cb: (action: string) => void) => {
      listeners.push(cb)
      return unsubscribe
    })
    window.api = { app: { onMenuAction } } as unknown as typeof window.api

    const handlers = {
      onCheckUpdates: jest.fn(),
      onOpenHelp: jest.fn(),
      onOpenSettings: jest.fn(),
      onNewProject: jest.fn(),
      onOpenProject: jest.fn(),
      onSaveProject: jest.fn()
    }
    const { unmount, rerender } = renderHook(
      (closeDecisionOpen: boolean) => useAppMenuActions({ ...handlers, closeDecisionOpen }),
      { initialProps: false }
    )

    expect(onMenuAction).toHaveBeenCalledTimes(1)
    expect(listeners).toHaveLength(1)

    act(() => {
      listeners[0]('check-updates')
      listeners[0]('open-help')
      listeners[0]('open-settings')
      listeners[0]('new-project')
      listeners[0]('open-project')
      listeners[0]('save-project')
    })
    expect(handlers.onCheckUpdates).toHaveBeenCalledTimes(1)
    expect(handlers.onOpenHelp).toHaveBeenCalledTimes(1)
    expect(handlers.onOpenSettings).toHaveBeenCalledTimes(1)
    expect(handlers.onNewProject).toHaveBeenCalledTimes(1)
    expect(handlers.onOpenProject).toHaveBeenCalledTimes(1)
    expect(handlers.onSaveProject).toHaveBeenCalledTimes(1)

    rerender(true)
    act(() => {
      for (const action of [
        'new-project',
        'open-project',
        'save-project',
        'open-settings',
        'open-help',
        'check-updates'
      ])
        listeners[0](action)
    })
    for (const handler of Object.values(handlers)) expect(handler).toHaveBeenCalledTimes(1)
    rerender(false)
    act(() => listeners[0]('open-project'))
    expect(handlers.onOpenProject).toHaveBeenCalledTimes(2)
    expect(onMenuAction).toHaveBeenCalledTimes(1)
    unmount()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })
})
