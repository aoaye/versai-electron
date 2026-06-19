import { useEffect } from 'react'
import { useSettingsStore } from '../stores'

export function useTheme(): {
  theme: 'dark' | 'light' | 'system'
  isDark: boolean
  setTheme: (theme: 'dark' | 'light' | 'system') => Promise<void>
} {
  const theme = useSettingsStore((state) => state.theme)
  const setStoreTheme = useSettingsStore((state) => state.setTheme)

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

    const applyTheme = (): void => {
      if (theme === 'dark') {
        root.classList.add('dark')
        root.classList.remove('light')
      } else if (theme === 'light') {
        root.classList.add('light')
        root.classList.remove('dark')
      } else {
        // system theme
        const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches
        if (systemDark) {
          root.classList.add('dark')
          root.classList.remove('light')
        } else {
          root.classList.add('light')
          root.classList.remove('dark')
        }
      }
    }

    applyTheme()

    // Listen to system color scheme changes if theme is system
    if (theme === 'system') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
      const listener = (): void => applyTheme()
      mediaQuery.addEventListener('change', listener)
      return () => mediaQuery.removeEventListener('change', listener)
    }

    return undefined
  }, [theme])

  const changeTheme = async (newTheme: 'dark' | 'light' | 'system'): Promise<void> => {
    setStoreTheme(newTheme)
    await window.api.settings.update({ theme: newTheme })
  }

  const systemDark =
    typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)').matches : true
  const isDark = theme === 'dark' || (theme === 'system' && systemDark)

  return {
    theme,
    isDark,
    setTheme: changeTheme
  }
}
