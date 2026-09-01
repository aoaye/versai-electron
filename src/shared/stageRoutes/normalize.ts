import {
  PRIMARY_STAGE_ROUTE_ID,
  STAGE_ROUTE_FORMAT_VERSION,
  type StageRoute,
  type StageRouteLibrary
} from './types'

export function defaultStageRouteLibrary(activeProfileId: string): StageRouteLibrary {
  return {
    formatVersion: STAGE_ROUTE_FORMAT_VERSION,
    routes: [
      {
        id: PRIMARY_STAGE_ROUTE_ID,
        name: 'Stage',
        profileId: activeProfileId,
        enabled: false,
        bindingStatus: 'available'
      }
    ]
  }
}

export function normaliseStageRouteLibrary(
  raw: unknown,
  fallbackProfileId: string
): StageRouteLibrary {
  if (!raw || typeof raw !== 'object') {
    return defaultStageRouteLibrary(fallbackProfileId)
  }
  const o = raw as Record<string, unknown>
  if (o.formatVersion !== STAGE_ROUTE_FORMAT_VERSION || !Array.isArray(o.routes)) {
    return defaultStageRouteLibrary(fallbackProfileId)
  }

  const routes: StageRoute[] = []
  const seen = new Set<string>()
  for (const entry of o.routes) {
    if (!entry || typeof entry !== 'object') continue
    const r = entry as Record<string, unknown>
    if (typeof r.id !== 'string' || !r.id || seen.has(r.id)) continue
    if (typeof r.profileId !== 'string' || !r.profileId) continue
    seen.add(r.id)
    routes.push({
      id: r.id,
      name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : 'Stage',
      profileId: r.profileId,
      displayId: typeof r.displayId === 'number' ? r.displayId : undefined,
      enabled: r.enabled === true,
      bindingStatus:
        r.bindingStatus === 'disconnected' || r.bindingStatus === 'error'
          ? r.bindingStatus
          : 'available'
    })
  }

  if (routes.length === 0) {
    return defaultStageRouteLibrary(fallbackProfileId)
  }

  if (!seen.has(PRIMARY_STAGE_ROUTE_ID)) {
    routes.unshift({
      id: PRIMARY_STAGE_ROUTE_ID,
      name: 'Stage',
      profileId: fallbackProfileId,
      enabled: false,
      bindingStatus: 'available'
    })
  }

  return { formatVersion: STAGE_ROUTE_FORMAT_VERSION, routes }
}

export function getStageRoute(library: StageRouteLibrary, routeId: string): StageRoute | undefined {
  return library.routes.find((r) => r.id === routeId)
}

export function upsertStageRoute(library: StageRouteLibrary, route: StageRoute): StageRouteLibrary {
  const index = library.routes.findIndex((r) => r.id === route.id)
  const routes =
    index >= 0
      ? library.routes.map((r, i) => (i === index ? route : r))
      : [...library.routes, route]
  return { ...library, routes }
}

export function countEnabledRoutes(library: StageRouteLibrary): number {
  return library.routes.filter((r) => r.enabled).length
}

/** Core Free: at most one enabled route without multiProfile capability. */
export function canEnableAnotherRoute(
  library: StageRouteLibrary,
  hasMultiProfileCapability: boolean
): boolean {
  if (hasMultiProfileCapability) return true
  return countEnabledRoutes(library) < 1
}
