import { useMemo } from 'react'
import { useBibleStore } from '../stores/bibleStore'
import { useSettingsStore } from '../stores/settingsStore'
import { formatTranslationLabel } from '../../../shared/translationSelection'

export function useTranslationSelection(): {
  installed: ReturnType<typeof useBibleStore.getState>['installedBibles']
  primaryTranslationId: string | null
  secondaryTranslationId: string | null
  isDualActive: boolean
  primaryLabel: string
  secondaryLabel: string
  setPrimary: (id: string) => Promise<void>
  setSecondary: (id: string | null) => Promise<void>
  swap: () => Promise<void>
} {
  const installed = useBibleStore((state) => state.installedBibles)
  const installedIds = useMemo(() => installed.map((bible) => bible.id), [installed])
  const primaryTranslationId = useSettingsStore((state) => state.primaryTranslationId)
  const secondaryTranslationId = useSettingsStore((state) => state.secondaryTranslationId)
  const translationLabelFormat = useSettingsStore((state) => state.translationLabelFormat)
  const setPrimaryTranslation = useSettingsStore((state) => state.setPrimaryTranslation)
  const setSecondaryTranslation = useSettingsStore((state) => state.setSecondaryTranslation)
  const swapTranslations = useSettingsStore((state) => state.swapTranslations)

  const primaryTranslation = installed.find((bible) => bible.id === primaryTranslationId)
  const secondaryTranslation = installed.find((bible) => bible.id === secondaryTranslationId)
  const primaryLabel = formatTranslationLabel(primaryTranslation, translationLabelFormat)
  const secondaryLabel = formatTranslationLabel(secondaryTranslation, translationLabelFormat)

  return {
    installed,
    primaryTranslationId,
    secondaryTranslationId,
    isDualActive: Boolean(primaryTranslationId && secondaryTranslationId),
    primaryLabel,
    secondaryLabel,
    setPrimary: (id) => setPrimaryTranslation(id, installedIds),
    setSecondary: (id) => setSecondaryTranslation(id, installedIds),
    swap: () => swapTranslations(installedIds)
  }
}

export function usePrimaryTranslationId(): string | null {
  return useSettingsStore((state) => state.primaryTranslationId)
}
