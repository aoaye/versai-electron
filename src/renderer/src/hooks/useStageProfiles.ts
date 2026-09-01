import { useCallback } from 'react'
import { useSettingsStore } from '../stores'
import {
  duplicateStageProfile,
  exportStageProfileJson,
  importStageProfileJson,
  removeCustomStageProfile,
  resetBuiltInStageProfile,
  setActiveStageProfile,
  upsertStageProfile,
  type StageProfile,
  type StageProfileLibrary
} from '../../../shared/stageProfiles'

export function useStageProfiles(): {
  library: StageProfileLibrary
  profiles: StageProfile[]
  activeProfileId: string
  setActive: (id: string) => Promise<void>
  saveProfile: (profile: StageProfile) => Promise<void>
  duplicate: (id: string) => Promise<StageProfile | null>
  resetBuiltin: (id: string) => Promise<StageProfile | null>
  removeCustom: (id: string) => Promise<void>
  importJson: (
    json: string
  ) => Promise<{ ok: true; profile: StageProfile } | { ok: false; error: string }>
  exportJson: (id: string) => string | null
} {
  const library = useSettingsStore((s) => s.stageProfiles)
  const updateSettings = useSettingsStore((s) => s.updateSettings)

  const persist = useCallback(
    async (next: StageProfileLibrary) => {
      await updateSettings({ stageProfiles: next })
    },
    [updateSettings]
  )

  return {
    library,
    profiles: library.profiles,
    activeProfileId: library.activeProfileId,
    setActive: async (id) => {
      await persist(setActiveStageProfile(library, id))
    },
    saveProfile: async (profile) => {
      if (profile.isBuiltIn) return
      await persist(upsertStageProfile(library, { ...profile, revision: profile.revision + 1 }))
    },
    duplicate: async (id) => {
      const source = library.profiles.find((p) => p.id === id)
      if (!source) return null
      const copy = duplicateStageProfile(source)
      await persist(upsertStageProfile(library, copy))
      return copy
    },
    resetBuiltin: async (id) => {
      const reset = resetBuiltInStageProfile(id)
      if (!reset) return null
      await persist(upsertStageProfile(library, reset))
      return reset
    },
    removeCustom: async (id) => {
      await persist(removeCustomStageProfile(library, id))
    },
    importJson: async (json) => {
      const result = importStageProfileJson(json)
      if (!result.ok) return result
      await persist(upsertStageProfile(library, result.profile))
      return result
    },
    exportJson: (id) => {
      const profile = library.profiles.find((p) => p.id === id)
      if (!profile) return null
      return exportStageProfileJson(profile)
    }
  }
}
