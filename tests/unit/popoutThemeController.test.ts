/**
 * @jest-environment jsdom
 */
import { themeAbyssSpaced, themeLightSpaced } from 'dockview-react'
import { createPopoutThemeController } from '../../src/renderer/src/workspace/popoutThemeController'
import { VERSAI_DOCKVIEW_THEME_CLASS } from '../../src/renderer/src/workspace/versaiDockviewTheme'

/** Controllable `matchMedia`; jsdom's never changes `matches`. */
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

function flushObserver(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

describe('popout theme controller (VRS-327)', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    document.body.className = ''
    document.documentElement.className = ''
  })

  it('themes the pop-out body for an explicit setting', () => {
    installMatchMedia(false)
    const controller = createPopoutThemeController()
    controller.apply('dark')
    expect(controller.isDark()).toBe(true)
    expect(document.body.classList.contains(themeAbyssSpaced.className)).toBe(true)
    expect(document.body.classList.contains(VERSAI_DOCKVIEW_THEME_CLASS)).toBe(true)
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    controller.apply('light')
    expect(document.body.classList.contains(themeLightSpaced.className)).toBe(true)
    expect(document.body.classList.contains(themeAbyssSpaced.className)).toBe(false)
    controller.dispose()
  })

  /*
   * The stored setting string does not change when the OS scheme flips, so no
   * theme-sync IPC arrives; the pop-out has to notice on its own.
   */
  it('follows an OS scheme change while the setting is system', () => {
    const media = installMatchMedia(false)
    const controller = createPopoutThemeController()
    controller.apply('system')
    expect(controller.isDark()).toBe(false)
    expect(document.body.classList.contains(themeLightSpaced.className)).toBe(true)

    media.setDark(true)
    expect(controller.isDark()).toBe(true)
    expect(document.body.classList.contains(themeAbyssSpaced.className)).toBe(true)
    expect(document.body.classList.contains(themeLightSpaced.className)).toBe(false)
    controller.dispose()
  })

  it('ignores an OS scheme change once an explicit theme is set', () => {
    const media = installMatchMedia(false)
    const controller = createPopoutThemeController()
    controller.apply('light')
    media.setDark(true)
    expect(controller.isDark()).toBe(false)
    expect(document.body.classList.contains(themeLightSpaced.className)).toBe(true)
    controller.dispose()
  })

  it('themes the Dockview container once it is appended', async () => {
    installMatchMedia(true)
    const controller = createPopoutThemeController()
    controller.apply('dark')

    const container = document.createElement('div')
    container.id = 'dv-popout-window'
    document.body.appendChild(container)
    await flushObserver()

    expect(container.classList.contains(themeAbyssSpaced.className)).toBe(true)
    expect(container.classList.contains(VERSAI_DOCKVIEW_THEME_CLASS)).toBe(true)
    controller.dispose()
  })

  it('replaces a stale theme class Dockview copied onto the container', () => {
    installMatchMedia(true)
    const container = document.createElement('div')
    container.id = 'dv-popout-window'
    container.classList.add(themeLightSpaced.className)
    document.body.appendChild(container)

    const controller = createPopoutThemeController()
    controller.apply('dark')
    expect(container.classList.contains(themeLightSpaced.className)).toBe(false)
    expect(container.classList.contains(themeAbyssSpaced.className)).toBe(true)
    controller.dispose()
  })

  it('stops reacting after dispose', () => {
    const media = installMatchMedia(false)
    const controller = createPopoutThemeController()
    controller.apply('system')
    controller.dispose()
    media.setDark(true)
    expect(controller.isDark()).toBe(false)
  })
})
