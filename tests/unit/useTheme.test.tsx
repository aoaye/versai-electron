/**
 * @jest-environment jsdom
 */
import { act, render } from '@testing-library/react'
import { useTheme } from '../../src/renderer/src/hooks/useTheme'

let storeTheme: 'dark' | 'light' | 'system' = 'system'
const setStoreTheme = jest.fn((next: 'dark' | 'light' | 'system') => {
  storeTheme = next
})

jest.mock('../../src/renderer/src/stores', () => ({
  useSettingsStore: (selector: (state: unknown) => unknown) =>
    selector({ theme: storeTheme, setTheme: setStoreTheme })
}))

/** Minimal controllable `matchMedia` — jsdom's never changes `matches`. */
function installMatchMedia(initialDark: boolean): { setDark: (dark: boolean) => void } {
  let dark = initialDark
  const listeners = new Set<() => void>()
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      media: query,
      get matches() {
        return dark
      },
      addEventListener: (_type: string, cb: () => void) => listeners.add(cb),
      removeEventListener: (_type: string, cb: () => void) => listeners.delete(cb),
      addListener: (cb: () => void) => listeners.add(cb),
      removeListener: (cb: () => void) => listeners.delete(cb),
      dispatchEvent: () => true,
      onchange: null
    })
  })
  return {
    setDark: (next: boolean) => {
      dark = next
      for (const cb of listeners) cb()
    }
  }
}

function Probe({ seen }: { seen: boolean[] }): null {
  const { isDark } = useTheme()
  seen.push(isDark)
  return null
}

describe('useTheme isDark reactivity (VRS-327)', () => {
  beforeEach(() => {
    storeTheme = 'system'
    setStoreTheme.mockClear()
    document.documentElement.className = ''
    ;(window as unknown as { api: unknown }).api = {
      settings: {
        get: () => Promise.resolve({ success: true, data: { theme: storeTheme } }),
        update: () => Promise.resolve({ success: true })
      }
    }
  })

  /*
   * The Dockview spaced theme is chosen from `isDark` during render, so an OS
   * scheme change under Theme: System has to re-render, not just retag the
   * document. Reading matchMedia inline left the dock on the previous scheme.
   */
  it('re-renders with a new isDark when the OS scheme changes under Theme: System', () => {
    const media = installMatchMedia(false)
    const seen: boolean[] = []
    render(<Probe seen={seen} />)
    expect(seen.at(-1)).toBe(false)

    act(() => {
      media.setDark(true)
    })
    expect(seen.at(-1)).toBe(true)

    act(() => {
      media.setDark(false)
    })
    expect(seen.at(-1)).toBe(false)
  })

  it('keeps the document class in step with the reported isDark', () => {
    const media = installMatchMedia(false)
    render(<Probe seen={[]} />)
    expect(document.documentElement.classList.contains('light')).toBe(true)

    act(() => {
      media.setDark(true)
    })
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(document.documentElement.classList.contains('light')).toBe(false)
  })

  it('ignores the OS scheme when an explicit theme is chosen', () => {
    storeTheme = 'light'
    const media = installMatchMedia(false)
    const seen: boolean[] = []
    render(<Probe seen={seen} />)
    expect(seen.at(-1)).toBe(false)

    act(() => {
      media.setDark(true)
    })
    expect(seen.at(-1)).toBe(false)
  })

  it('stops listening once unmounted', () => {
    const media = installMatchMedia(false)
    const seen: boolean[] = []
    const { unmount } = render(<Probe seen={seen} />)
    unmount()
    const count = seen.length
    act(() => {
      media.setDark(true)
    })
    expect(seen.length).toBe(count)
  })
})
