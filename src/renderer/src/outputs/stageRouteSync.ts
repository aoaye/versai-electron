import {
  PRIMARY_STAGE_ROUTE_ID,
  getStageRoute,
  type StageRouteLibrary
} from '../../../shared/stageRoutes'
import type { AppSettings, OutputProfile } from '../../../shared/types'

type OutputsMap = NonNullable<AppSettings['outputs']>

/** Keep legacy `outputs.stage` in sync with the primary route for window boot paths. */
export function syncLegacyStageOutput(routes: StageRouteLibrary, outputs: OutputsMap): OutputsMap {
  const primary = getStageRoute(routes, PRIMARY_STAGE_ROUTE_ID)
  if (!primary) return outputs
  return {
    ...outputs,
    stage: {
      ...outputs.stage,
      enabled: primary.enabled,
      displayId: primary.displayId
    }
  }
}

export function primaryRouteFromLegacyOutput(
  routes: StageRouteLibrary,
  stageOutput: OutputProfile | undefined
): StageRouteLibrary {
  if (!stageOutput) return routes
  return {
    ...routes,
    routes: routes.routes.map((route) =>
      route.id === PRIMARY_STAGE_ROUTE_ID
        ? {
            ...route,
            enabled: stageOutput.enabled === true,
            displayId: stageOutput.displayId,
            bindingStatus: route.bindingStatus
          }
        : route
    )
  }
}
