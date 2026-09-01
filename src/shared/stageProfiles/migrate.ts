import { defaultStageProfileLibrary, normaliseStageProfileLibrary } from './normalize'
import type { StageProfileLibrary } from './types'

/**
 * Ensure AppSettings carries a valid Stage profile library.
 * First-run / pre-VRS-176 installs get the Stage Confidence default that matches
 * hardcoded StageApp chrome (wall clock, countdown, current slide on black).
 *
 * `outputs.stage` enable/displayId/backgroundMode are intentionally left alone —
 * routing remains VRS-056 / VRS-177. Display template assignments are not mutated.
 */
export function migrateStageProfiles(raw: unknown): {
  library: StageProfileLibrary
  didMigrate: boolean
} {
  if (raw == null) {
    return { library: defaultStageProfileLibrary(), didMigrate: true }
  }
  const library = normaliseStageProfileLibrary(raw)
  return { library, didMigrate: false }
}
