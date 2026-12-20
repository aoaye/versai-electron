import { useSettingsStore } from './stores/settingsStore'
const english = {
  Freeze: 'Freeze',
  Frozen: 'Frozen',
  Clear: 'Clear',
  Logo: 'Logo',
  Blackout: 'Blackout',
  goLive: 'Go Live',
  Audience: 'Audience',
  Stage: 'Stage',
  Stream: 'Stream',
  On: 'On',
  Off: 'Off',
  Shortcuts: 'Shortcuts'
}
const labels: Record<string, typeof english> = {
  en: english,
  es: {
    Freeze: 'Congelar',
    Frozen: 'Congelado',
    Clear: 'Limpiar',
    Logo: 'Logo',
    Blackout: 'A negro',
    goLive: 'En directo',
    Audience: 'Público',
    Stage: 'Escena',
    Stream: 'Emisión',
    On: 'Sí',
    Off: 'No',
    Shortcuts: 'Atajos'
  },
  fr: {
    Freeze: 'Figer',
    Frozen: 'Figé',
    Clear: 'Effacer',
    Logo: 'Logo',
    Blackout: 'Écran noir',
    goLive: 'Diffuser',
    Audience: 'Public',
    Stage: 'Scène',
    Stream: 'Flux',
    On: 'Oui',
    Off: 'Non',
    Shortcuts: 'Raccourcis'
  }
}
export function useLiveLabels(): typeof english {
  const language = useSettingsStore((s) => s.language)
  return Object.hasOwn(labels, language) ? labels[language] : english
}
