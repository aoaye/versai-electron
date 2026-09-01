import { PRIMARY_STAGE_ROUTE_ID } from './types'
import { defaultStageRouteLibrary, normaliseStageRouteLibrary } from './normalize'
import type { StageRouteLibrary } from './types'

type LegacyOutputsStage = {
  enabled?: boolean
  displayId?: number
}

/**
 * Migrate legacy singleton `outputs.stage` into `stageRoutes` with one primary route.
 * Does not remove `outputs.stage` — window enable path still reads it until fully migrated.
 */
export function migrateStageRoutes(input: {
  stageRoutes?: unknown
  outputsStage?: LegacyOutputsStage
  activeProfileId: string
}): { library: StageRouteLibrary; didMigrate: boolean } {
  if (input.stageRoutes != null) {
    return {
      library: normaliseStageRouteLibrary(input.stageRoutes, input.activeProfileId),
      didMigrate: false
    }
  }

  const library = defaultStageRouteLibrary(input.activeProfileId)
  const legacy = input.outputsStage
  if (!legacy) {
    return { library, didMigrate: true }
  }

  const primary = library.routes.find((r) => r.id === PRIMARY_STAGE_ROUTE_ID)!
  return {
    library: {
      ...library,
      routes: library.routes.map((r) =>
        r.id === PRIMARY_STAGE_ROUTE_ID
          ? {
              ...primary,
              enabled: legacy.enabled === true,
              displayId: legacy.displayId,
              bindingStatus: 'available' as const
            }
          : r
      )
    },
    didMigrate: true
  }
}
