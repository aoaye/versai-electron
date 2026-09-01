import {
  PRIMARY_STAGE_ROUTE_ID,
  canEnableAnotherRoute,
  defaultStageRouteLibrary,
  migrateStageRoutes,
  normaliseStageRouteLibrary
} from '../../src/shared/stageRoutes'

describe('stage routes', () => {
  it('migrates legacy outputs.stage into primary route', () => {
    const { library, didMigrate } = migrateStageRoutes({
      outputsStage: { enabled: true, displayId: 42 },
      activeProfileId: 'builtin:stage-confidence'
    })
    expect(didMigrate).toBe(true)
    const primary = library.routes.find((r) => r.id === PRIMARY_STAGE_ROUTE_ID)
    expect(primary?.enabled).toBe(true)
    expect(primary?.displayId).toBe(42)
    expect(primary?.profileId).toBe('builtin:stage-confidence')
  })

  it('Core Free allows only one enabled route without multiProfile', () => {
    const library = defaultStageRouteLibrary('builtin:stage-confidence')
    const enabled = {
      ...library,
      routes: library.routes.map((r) => ({ ...r, enabled: true }))
    }
    expect(canEnableAnotherRoute(library, false)).toBe(true)
    expect(canEnableAnotherRoute(enabled, false)).toBe(false)
    expect(canEnableAnotherRoute(enabled, true)).toBe(true)
  })

  it('normalises invalid libraries to a primary route', () => {
    const library = normaliseStageRouteLibrary(null, 'builtin:stage-confidence')
    expect(library.routes.some((r) => r.id === PRIMARY_STAGE_ROUTE_ID)).toBe(true)
  })
})
