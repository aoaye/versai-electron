import { listBuiltinStageProfiles } from './presets'
import type { StageProfile, StageProfileLibrary } from './types'
import { STAGE_PROFILE_FORMAT_VERSION } from './types'
import { validateStageProfile, validateStageProfileLibrary } from './validate'

export function defaultStageProfileLibrary(): StageProfileLibrary {
  const profiles = listBuiltinStageProfiles()
  return {
    formatVersion: STAGE_PROFILE_FORMAT_VERSION,
    profiles,
    activeProfileId: 'builtin:stage-confidence'
  }
}

/**
 * Merge persisted library with builtins. Custom profiles are kept; missing builtins
 * are re-inserted; activeProfileId falls back to Stage Confidence when invalid.
 */
export function normaliseStageProfileLibrary(raw: unknown): StageProfileLibrary {
  const builtins = listBuiltinStageProfiles()
  const builtinById = new Map(builtins.map((p) => [p.id, p]))

  if (!raw || typeof raw !== 'object') {
    return defaultStageProfileLibrary()
  }

  const validated = validateStageProfileLibrary(raw)
  if (!validated.ok) {
    // Best-effort: accept any valid individual profiles from a partial library.
    const o = raw as Record<string, unknown>
    const profiles: StageProfile[] = []
    const seen = new Set<string>()
    if (Array.isArray(o.profiles)) {
      for (const entry of o.profiles) {
        const result = validateStageProfile(entry)
        if (!result.ok) continue
        if (seen.has(result.profile.id)) continue
        seen.add(result.profile.id)
        // Prefer fresh builtin revision when id matches a builtin.
        profiles.push(builtinById.get(result.profile.id) ?? result.profile)
      }
    }
    for (const builtin of builtins) {
      if (!seen.has(builtin.id)) {
        profiles.push(builtin)
        seen.add(builtin.id)
      }
    }
    if (profiles.length === 0) {
      return defaultStageProfileLibrary()
    }
    const active =
      typeof o.activeProfileId === 'string' && seen.has(o.activeProfileId)
        ? o.activeProfileId
        : 'builtin:stage-confidence'
    return {
      formatVersion: STAGE_PROFILE_FORMAT_VERSION,
      profiles,
      activeProfileId: seen.has(active) ? active : profiles[0].id
    }
  }

  const { library } = validated
  const seen = new Set(library.profiles.map((p) => p.id))
  const profiles = library.profiles.map((p) => builtinById.get(p.id) ?? p)
  for (const builtin of builtins) {
    if (!seen.has(builtin.id)) {
      profiles.push(builtin)
      seen.add(builtin.id)
    }
  }
  const activeId = seen.has(library.activeProfileId)
    ? library.activeProfileId
    : 'builtin:stage-confidence'
  return {
    formatVersion: STAGE_PROFILE_FORMAT_VERSION,
    profiles,
    activeProfileId: seen.has(activeId) ? activeId : profiles[0].id
  }
}

export function getActiveStageProfile(library: StageProfileLibrary): StageProfile {
  return getStageProfileById(library, library.activeProfileId)
}

export function getStageProfileById(library: StageProfileLibrary, profileId: string): StageProfile {
  return (
    library.profiles.find((p) => p.id === profileId) ??
    library.profiles[0] ??
    listBuiltinStageProfiles()[0]
  )
}
