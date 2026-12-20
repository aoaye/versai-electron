import { useSettingsStore } from '../stores/settingsStore'
export function useDiagnosticsMode(): boolean {
  return useSettingsStore((s) =>
    Boolean(
      s.liveSuggestionDiagnosticsEnabled ||
      s.lyricTrackingDiagnosticsEnabled ||
      s.timeCodeDiagnosticsEnabled
    )
  )
}
