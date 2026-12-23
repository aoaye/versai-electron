import { renderHook } from '@testing-library/react'
import { useUnsavedChangesGuard } from '../../../src/renderer/src/hooks/useUnsavedChangesGuard'

describe('useUnsavedChangesGuard', () => {
  it('prevents unload when the song editor is dirty and removes the listener on unmount', () => {
    const { unmount, rerender } = renderHook(
      ({ dirty }: { dirty: boolean }) => useUnsavedChangesGuard(dirty),
      { initialProps: { dirty: true } }
    )

    const dirtyEvent = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent
    Object.defineProperty(dirtyEvent, 'returnValue', { writable: true, value: undefined })
    const preventSpy = jest.spyOn(dirtyEvent, 'preventDefault')
    window.dispatchEvent(dirtyEvent)
    expect(preventSpy).toHaveBeenCalled()

    rerender({ dirty: false })
    const cleanEvent = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent
    const cleanPrevent = jest.spyOn(cleanEvent, 'preventDefault')
    window.dispatchEvent(cleanEvent)
    expect(cleanPrevent).not.toHaveBeenCalled()

    unmount()
    const after = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent
    const afterPrevent = jest.spyOn(after, 'preventDefault')
    window.dispatchEvent(after)
    expect(afterPrevent).not.toHaveBeenCalled()
  })
})

it('consumes discard permission exactly once and protects subsequent reloads', () => {
  const { result } = renderHook(() => useUnsavedChangesGuard(true))
  result.current()
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
})
