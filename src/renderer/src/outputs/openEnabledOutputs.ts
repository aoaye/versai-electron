import type { AppSettings, OutputProfile } from '../../../shared/types'
import {
  PRIMARY_STAGE_ROUTE_ID,
  getStageRoute,
  normaliseStageRouteLibrary
} from '../../../shared/stageRoutes'
import { normaliseStageProfileLibrary } from '../../../shared/stageProfiles'
import { openStageRouteAndSync } from './syncOutputPayloads'

type OutputsMap = NonNullable<AppSettings['outputs']>

/**
 * Open windows for outputs marked enabled in settings.
 * Used after operator-ready (idle) or explicit Outputs actions — not on the
 * critical startup path (VRS-067).
 */
export async function openEnabledOutputWindows(
  outputs: OutputsMap | null | undefined,
  opts?: {
    /** Persist audience displayId when auto-assigning an external screen. */
    updateAudienceDisplayId?: (displayId: number) => Promise<void> | void
    stageRoutes?: AppSettings['stageRoutes']
    stageProfiles?: AppSettings['stageProfiles']
  }
): Promise<void> {
  if (!outputs) return

  if (outputs.audience?.enabled) {
    let audienceDisplayId = outputs.audience.displayId
    if (audienceDisplayId === undefined) {
      const res = await window.api.display?.getScreens()
      const displays = res?.success && res.data ? res.data : []
      const external = displays.find((d) => !d.isPrimary)
      if (external) {
        audienceDisplayId = external.id
        await opts?.updateAudienceDisplayId?.(external.id)
      }
    }
    await window.api.audience.openWindow(audienceDisplayId)
  }

  const profileLibrary = normaliseStageProfileLibrary(opts?.stageProfiles)
  const routeLibrary = opts?.stageRoutes
    ? normaliseStageRouteLibrary(opts.stageRoutes, profileLibrary.activeProfileId)
    : null

  const stageRoutes = routeLibrary?.routes.filter((route) => route.enabled) ?? []
  if (stageRoutes.length > 0) {
    for (const route of stageRoutes) {
      if (route.displayId === undefined || route.bindingStatus === 'disconnected') continue
      const opened = await openStageRouteAndSync(route.id, route.displayId)
      if (!opened) {
        // Main denied (e.g. second route without multiProfile). Leave remaining routes unopened.
        break
      }
    }
  } else if (outputs.stage?.enabled && outputs.stage.displayId !== undefined) {
    await openStageRouteAndSync(PRIMARY_STAGE_ROUTE_ID, outputs.stage.displayId)
  }

  if (outputs.stream?.enabled) {
    await window.api.stream?.openWindow(outputs.stream.displayId, {
      transparent: outputs.stream.backgroundMode === 'transparent'
    })
  }
}

export function mergeAudienceDisplayId(
  outputs: OutputsMap,
  displayId: number
): Record<'audience' | 'stage' | 'stream', OutputProfile> {
  return {
    ...outputs,
    audience: { ...outputs.audience, displayId }
  }
}

export function listEnabledStageRouteIds(
  stageRoutes: AppSettings['stageRoutes'],
  activeProfileId: string
): string[] {
  if (!stageRoutes) return []
  const library = normaliseStageRouteLibrary(stageRoutes, activeProfileId)
  return library.routes
    .filter((route) => route.enabled && route.displayId !== undefined)
    .map((route) => route.id)
}

export function getStageRouteDisplay(
  stageRoutes: AppSettings['stageRoutes'],
  routeId: string,
  activeProfileId: string
): number | undefined {
  if (!stageRoutes) return undefined
  const library = normaliseStageRouteLibrary(stageRoutes, activeProfileId)
  return getStageRoute(library, routeId)?.displayId
}
