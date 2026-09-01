import {
  canEnableAnotherRoute,
  normaliseStageRouteLibrary,
  PRIMARY_STAGE_ROUTE_ID,
  STAGE_ROUTE_FORMAT_VERSION
} from '../../src/shared/stageRoutes'
import { normaliseStageProfileLibrary } from '../../src/shared/stageProfiles'
import { isNdiStartAllowed, normalizeNdiOutputSettings } from '../../src/shared/ndi'
import {
  defaultAudioRoutingLibrary,
  isAudioRoutingActivationAllowed,
  normaliseAudioRoutingLibrary
} from '../../src/shared/audioRouting'

/**
 * Downgrade compatibility fixtures (VRS-188): premium persisted structures
 * must round-trip under Core without data loss; new premium sessions stay gated.
 */
describe('capability downgrade fixtures (VRS-188)', () => {
  it('retains multi-route Stage data under Core and gates a second enable', () => {
    const profiles = normaliseStageProfileLibrary(undefined)
    const routes = normaliseStageRouteLibrary(
      {
        formatVersion: STAGE_ROUTE_FORMAT_VERSION,
        routes: [
          {
            id: PRIMARY_STAGE_ROUTE_ID,
            name: 'Primary',
            profileId: profiles.activeProfileId,
            enabled: true,
            displayId: 1,
            bindingStatus: 'available'
          },
          {
            id: 'route:aux-2',
            name: 'Aux',
            profileId: profiles.activeProfileId,
            enabled: true,
            displayId: 2,
            bindingStatus: 'available'
          }
        ]
      },
      profiles.activeProfileId
    )
    expect(routes.routes).toHaveLength(2)
    expect(routes.routes.map((r) => r.id)).toEqual([PRIMARY_STAGE_ROUTE_ID, 'route:aux-2'])
    // Already two enabled — Core cannot enable another; data still present.
    expect(canEnableAnotherRoute(routes, false)).toBe(false)
    expect(canEnableAnotherRoute(routes, true)).toBe(true)
  })

  it('retains NDI settings under Core and denies start without capability', () => {
    const ndi = normalizeNdiOutputSettings({
      enabled: true,
      sourceName: 'Pro Sanctuary',
      startOnEnable: true
    })
    expect(ndi.enabled).toBe(true)
    expect(ndi.sourceName).toBe('Pro Sanctuary')
    expect(isNdiStartAllowed(false)).toBe(false)
    expect(isNdiStartAllowed(true)).toBe(true)
  })

  it('retains multichannel audio profiles under Core and denies activation without capability', () => {
    const lib = normaliseAudioRoutingLibrary({
      ...defaultAudioRoutingLibrary(),
      activeProfileId: defaultAudioRoutingLibrary().profiles[0]!.id
    })
    expect(lib.profiles.length).toBeGreaterThan(0)
    const roundTrip = normaliseAudioRoutingLibrary(lib)
    expect(roundTrip.profiles.map((p) => p.id)).toEqual(lib.profiles.map((p) => p.id))
    expect(isAudioRoutingActivationAllowed(false)).toBe(false)
    expect(isAudioRoutingActivationAllowed(true)).toBe(true)
  })
})
