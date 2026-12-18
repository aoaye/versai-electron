export type OperatorMode = 'light' | 'dark' | 'system'

export interface OperatorAppearance {
  light: 'linen' | 'ivory'
  dark: 'slate' | 'midnight' | 'graphite' | 'black' | 'contrast'
  accent: 'indigo' | 'blue' | 'teal' | 'plum'
  density: 'compact' | 'comfortable' | 'spacious'
  textSize: 'small' | 'standard' | 'large'
  labels: 'auto' | 'icons' | 'show'
  reduceMotion: boolean
}

export type OperatorTheme = { mode: OperatorMode; appearance: OperatorAppearance }
export const DEFAULT_APPEARANCE: OperatorAppearance = {
  light: 'linen',
  dark: 'slate',
  accent: 'indigo',
  density: 'comfortable',
  textSize: 'standard',
  labels: 'auto',
  reduceMotion: false
}

export function normalizeAppearance(
  value?: Partial<OperatorAppearance> | null
): OperatorAppearance {
  const valid = <K extends keyof OperatorAppearance>(
    key: K,
    options: OperatorAppearance[K][]
  ): OperatorAppearance[K] => {
    const candidate = value?.[key]
    return candidate !== undefined && options.includes(candidate)
      ? candidate
      : DEFAULT_APPEARANCE[key]
  }
  return {
    light: valid('light', ['linen', 'ivory']),
    dark: valid('dark', ['slate', 'midnight', 'graphite', 'black', 'contrast']),
    accent: valid('accent', ['indigo', 'blue', 'teal', 'plum']),
    density: valid('density', ['compact', 'comfortable', 'spacious']),
    textSize: valid('textSize', ['small', 'standard', 'large']),
    labels: valid('labels', ['auto', 'icons', 'show']),
    reduceMotion: value?.reduceMotion === true
  }
}
