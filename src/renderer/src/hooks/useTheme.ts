import { useLayoutEffect, useSyncExternalStore } from 'react'
import { useSettingsStore } from '../stores'
import { applyOperatorTheme } from '../operatorTheme'
import type { OperatorMode } from '../../../shared/operatorAppearance'

function systemTheme(): MediaQueryList {
  return window.matchMedia('(prefers-color-scheme: dark)')
}
function subscribeSystemTheme(notify: () => void): () => void {
  const media = systemTheme()
  media.addEventListener('change', notify)
  return () => media.removeEventListener('change', notify)
}
function useSystemDark(): boolean {
  return useSyncExternalStore(subscribeSystemTheme, () => systemTheme().matches)
}

// Hydration belongs to useAppBoot. Only the operator root writes document styles.
export function useApplyTheme(): void {
  const mode = useSettingsStore((s) => s.theme)
  const appearance = useSettingsStore((s) => s.operatorAppearance)
  const dark = useSystemDark()
  useLayoutEffect(() => applyOperatorTheme({ mode, appearance }, dark), [mode, appearance, dark])
}

export function useTheme(): {
  theme: OperatorMode
  isDark: boolean
  setTheme: (mode: OperatorMode) => Promise<void>
} {
  const theme = useSettingsStore((s) => s.theme)
  const update = useSettingsStore((s) => s.updateSettings)
  const dark = useSystemDark()
  return {
    theme,
    isDark: theme === 'dark' || (theme === 'system' && dark),
    setTheme: (mode) => update({ theme: mode })
  }
}
