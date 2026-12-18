import { normalizeAppearance, type OperatorTheme } from '../../shared/operatorAppearance'

export function applyOperatorTheme({ mode, appearance }: OperatorTheme, systemDark: boolean): void {
  const root = document.documentElement
  const dark = mode === 'dark' || (mode === 'system' && systemDark)
  const prefs = normalizeAppearance(appearance)
  root.classList.toggle('dark', dark)
  root.classList.toggle('light', !dark)
  Object.assign(root.dataset, {
    palette: dark ? prefs.dark : prefs.light,
    accent: prefs.accent,
    density: prefs.density,
    textSize: prefs.textSize,
    labels: prefs.labels,
    motion: prefs.reduceMotion ? 'reduced' : 'system'
  })
}
