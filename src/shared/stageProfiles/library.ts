import { stableUuid } from '../slideDocuments/stableIds'
import { cloneBuiltinStageProfile } from './presets'
import { normaliseStageProfileLibrary } from './normalize'
import type { StageProfile, StageProfileLibrary } from './types'
import { STAGE_PROFILE_FORMAT_VERSION } from './types'
import { validateStageProfile, validateStageProfileLibrary } from './validate'

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** Duplicate any profile as a custom editable copy. */
export function duplicateStageProfile(
  profile: StageProfile,
  seed = `dup:${Date.now()}`
): StageProfile {
  const copy = cloneJson(profile)
  const widgetSeed = seed
  return {
    ...copy,
    id: stableUuid(`stage-profile:${seed}`),
    name: `${profile.name} Copy`,
    isBuiltIn: false,
    revision: 1,
    widgets: copy.widgets.map((w, index) => ({
      ...w,
      id: stableUuid(`stage-widget:${widgetSeed}:${index}:${w.type}`)
    }))
  }
}

export function resetBuiltInStageProfile(id: string): StageProfile | undefined {
  return cloneBuiltinStageProfile(id)
}

export function exportStageProfileJson(profile: StageProfile): string {
  return `${JSON.stringify(profile, null, 2)}\n`
}

export function importStageProfileJson(
  json: string,
  seed = `import:${Date.now()}`
): { ok: true; profile: StageProfile } | { ok: false; error: string } {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return { ok: false, error: 'Invalid JSON' }
  }
  const validated = validateStageProfile(parsed)
  if (!validated.ok) {
    return {
      ok: false,
      error: validated.issues.map((i) => `${i.path}: ${i.message}`).join('; ')
    }
  }
  // Imports always become custom copies so builtins cannot be overwritten by file.
  const imported = duplicateStageProfile({ ...validated.profile, isBuiltIn: false }, seed)
  return { ok: true, profile: imported }
}

export function exportStageProfileLibraryJson(library: StageProfileLibrary): string {
  return `${JSON.stringify(library, null, 2)}\n`
}

export function importStageProfileLibraryJson(
  json: string
): { ok: true; library: StageProfileLibrary } | { ok: false; error: string } {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return { ok: false, error: 'Invalid JSON' }
  }
  const validated = validateStageProfileLibrary(parsed)
  if (!validated.ok) {
    return {
      ok: false,
      error: validated.issues.map((i) => `${i.path}: ${i.message}`).join('; ')
    }
  }
  return { ok: true, library: normaliseStageProfileLibrary(validated.library) }
}

/**
 * Activate a profile. Core Free keeps a single active id; multi-active windows
 * are VRS-177. `allowMultiProfile` is reserved for VRS-187 capability checks —
 * when false, activation still switches the single active profile (does not
 * enable simultaneous actives).
 */
export function setActiveStageProfile(
  library: StageProfileLibrary,
  profileId: string
): StageProfileLibrary {
  if (!library.profiles.some((p) => p.id === profileId)) {
    return library
  }
  return {
    ...library,
    formatVersion: STAGE_PROFILE_FORMAT_VERSION,
    activeProfileId: profileId
  }
}

export function upsertStageProfile(
  library: StageProfileLibrary,
  profile: StageProfile
): StageProfileLibrary {
  const validated = validateStageProfile(profile)
  if (!validated.ok) return library
  const next = validated.profile
  const index = library.profiles.findIndex((p) => p.id === next.id)
  const profiles =
    index >= 0
      ? library.profiles.map((p, i) => (i === index ? next : p))
      : [...library.profiles, next]
  return { ...library, profiles }
}

export function removeCustomStageProfile(
  library: StageProfileLibrary,
  profileId: string
): StageProfileLibrary {
  const target = library.profiles.find((p) => p.id === profileId)
  if (!target || target.isBuiltIn) return library
  const profiles = library.profiles.filter((p) => p.id !== profileId)
  const activeProfileId =
    library.activeProfileId === profileId
      ? (profiles.find((p) => p.id === 'builtin:stage-confidence')?.id ?? profiles[0]?.id ?? '')
      : library.activeProfileId
  return normaliseStageProfileLibrary({ ...library, profiles, activeProfileId })
}
