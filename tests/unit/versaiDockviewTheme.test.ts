/**
 * @jest-environment jsdom
 */
import { themeAbyssSpaced, themeLightSpaced } from 'dockview-react'
import {
  VERSAI_DOCKVIEW_THEME_CLASS,
  WORKSPACE_COLLAPSED_STRIP_PX,
  createVersaiDockviewTheme,
  syncDockviewThemeClasses,
  versaiDockviewThemeClasses
} from '../../src/renderer/src/workspace/versaiDockviewTheme'

describe('VersAI Dockview spaced theme composition (VRS-327)', () => {
  it('composes the dark theme from the upstream abyss-spaced contract', () => {
    const theme = createVersaiDockviewTheme(true)
    expect(theme.colorScheme).toBe('dark')
    expect(theme.gap).toBe(10)
    expect(theme.dndOverlayMounting).toBe('absolute')
    expect(theme.dndPanelOverlay).toBe('group')
    expect(theme.className.split(' ')).toEqual([
      themeAbyssSpaced.className,
      VERSAI_DOCKVIEW_THEME_CLASS
    ])
  })

  it('composes the light theme from the upstream light-spaced contract', () => {
    const theme = createVersaiDockviewTheme(false)
    expect(theme.colorScheme).toBe('light')
    expect(theme.gap).toBe(10)
    expect(theme.dndOverlayMounting).toBe('absolute')
    expect(theme.dndPanelOverlay).toBe('group')
    expect(theme.className.split(' ')).toEqual([
      themeLightSpaced.className,
      VERSAI_DOCKVIEW_THEME_CLASS
    ])
  })

  it('gives light and dark distinct names so Dockview applies the change', () => {
    expect(createVersaiDockviewTheme(true).name).not.toBe(createVersaiDockviewTheme(false).name)
  })

  it('keeps a non-zero gap so groups render with gutters', () => {
    for (const isDark of [true, false]) {
      expect(createVersaiDockviewTheme(isDark).gap).toBeGreaterThan(0)
    }
  })

  it('orders the spaced base before the VersAI token class', () => {
    // Dockview's getDockviewTheme copies the FIRST dockview-theme-* class to
    // pop-outs; the spaced base must therefore come first.
    const [first] = versaiDockviewThemeClasses(true)
    expect(first).toBe(themeAbyssSpaced.className)
  })

  it('collapsed strip is at least the spaced tab strip height', () => {
    expect(WORKSPACE_COLLAPSED_STRIP_PX).toBeGreaterThanOrEqual(44)
  })
})

describe('syncDockviewThemeClasses (VRS-327 pop-out theme sync)', () => {
  it('adds both theme classes to an unstyled element', () => {
    const el = document.createElement('div')
    syncDockviewThemeClasses(el, true)
    expect(el.classList.contains(themeAbyssSpaced.className)).toBe(true)
    expect(el.classList.contains(VERSAI_DOCKVIEW_THEME_CLASS)).toBe(true)
  })

  it('replaces a stale spaced class when the scheme flips', () => {
    const el = document.createElement('div')
    syncDockviewThemeClasses(el, true)
    syncDockviewThemeClasses(el, false)
    expect(el.classList.contains(themeAbyssSpaced.className)).toBe(false)
    expect(el.classList.contains(themeLightSpaced.className)).toBe(true)
    expect(el.classList.contains(VERSAI_DOCKVIEW_THEME_CLASS)).toBe(true)
  })

  it('removes a foreign dockview theme class copied by Dockview', () => {
    const el = document.createElement('div')
    el.classList.add('dockview-theme-abyss')
    syncDockviewThemeClasses(el, false)
    expect(el.classList.contains('dockview-theme-abyss')).toBe(false)
    expect(el.classList.contains(themeLightSpaced.className)).toBe(true)
  })

  it('preserves unrelated classes', () => {
    const el = document.createElement('div')
    el.classList.add('dv-popout-window')
    syncDockviewThemeClasses(el, true)
    expect(el.classList.contains('dv-popout-window')).toBe(true)
  })

  it('is idempotent', () => {
    const el = document.createElement('div')
    syncDockviewThemeClasses(el, true)
    const first = el.className
    syncDockviewThemeClasses(el, true)
    expect(el.className).toBe(first)
  })
})
