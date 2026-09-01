export const STAGE_ROUTE_FORMAT_VERSION = 1 as const

/** Default Core Free route migrated from legacy `outputs.stage`. */
export const PRIMARY_STAGE_ROUTE_ID = 'route:primary' as const

export type StageRouteBindingStatus = 'available' | 'disconnected' | 'error'

export interface StageRoute {
  id: string
  name: string
  /** VRS-176 profile id bound to this output route. */
  profileId: string
  displayId?: number
  enabled: boolean
  bindingStatus: StageRouteBindingStatus
}

export interface StageRouteLibrary {
  formatVersion: typeof STAGE_ROUTE_FORMAT_VERSION
  routes: StageRoute[]
}
