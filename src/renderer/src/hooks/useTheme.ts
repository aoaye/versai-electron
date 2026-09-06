import { useEffect, useSyncExternalStore } from 'react'
import { useSettingsStore } from '../stores'

const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)'

function systemSchemeQuery(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null
  return window.matchMedia(SYSTEM_DARK_QUERY)
}

/**
 * Subscribed rather than read inline: consumers such as the Dockview spaced
 * theme derive render output from `isDark`, so an OS scheme change under
 * Theme: System has to re-render, not just retag the document (VRS-327).
 */
function subscribeSystemScheme(onStoreChange: () => void): () => void {
  const query = systemSchemeQuery()
  if (!query) return () => undefined
  query.addEventListener('change', onStoreChange)
  return () => query.removeEventListener('change', onStoreChange)
}

function getSystemDark(): boolean {
  return systemSchemeQuery()?.matches ?? true
}

export function useTheme(): {
  theme: 'dark' | 'light' | 'system'
  isDark: boolean
  setTheme: (theme: 'dark' | 'light' | 'system') => Promise<void>
} {
  const theme = useSettingsStore((state) => state.theme)
  const setStoreTheme = useSettingsStore((state) => state.setTheme)
  const systemDark = useSyncExternalStore(subscribeSystemScheme, getSystemDark, () => true)
  const isDark = theme === 'dark' || (theme === 'system' && systemDark)

  useEffect(() => {
    // 1. Fetch initial theme from Electron settings store
    window.api.settings.get().then((res) => {
      if (res.success && res.data?.theme) {
        setStoreTheme(res.data.theme)
      }
    })
  }, [setStoreTheme])

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', isDark)
    root.classList.toggle('light', !isDark)
  }, [isDark])

  const changeTheme = async (newTheme: 'dark' | 'light' | 'system'): Promise<void> => {
    setStoreTheme(newTheme)
    await window.api.settings.update({ theme: newTheme })
  }

  return {
    theme,
    isDark,
    setTheme: changeTheme
  }
}
