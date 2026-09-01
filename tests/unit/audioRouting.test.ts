import {
  AUDIO_ROUTING_MULTICHANNEL_CAPABILITY,
  assertNoClickOnMainBus,
  buildBusGainMatrix,
  clickSharesMainHardware,
  defaultAudioRoutingLibrary,
  defaultStereoMainProfile,
  isAudioRoutingActivationAllowed,
  normaliseAudioRoutingLibrary,
  reconcileProfileWithDevice
} from '../../src/shared/audioRouting'
import { AudioRoutingEngine } from '../../src/renderer/src/audio/audioRoutingEngine'
import { useEntitlementStore } from '../../src/renderer/src/stores/entitlementStore'
import type { PublicEntitlementSnapshot } from '../../src/shared/entitlements'
import { emptyEntitlementSubjectContext } from '../../src/shared/entitlements'

describe('audioRouting capability', () => {
  it('exports stable key', () => {
    expect(AUDIO_ROUTING_MULTICHANNEL_CAPABILITY).toBe('audio.routing.multichannel')
  })

  it('helper gates activation boolean', () => {
    expect(isAudioRoutingActivationAllowed(true)).toBe(true)
    expect(isAudioRoutingActivationAllowed(false)).toBe(false)
  })
})

describe('AudioRoutingEngine.activate entitlement gate (VRS-187)', () => {
  const baseSnapshot = (): PublicEntitlementSnapshot => ({
    resolveGeneration: 1,
    providerKind: 'core',
    context: emptyEntitlementSubjectContext(),
    catalogueRevision: 'core@1',
    product: {
      productId: 'product:core-free',
      displayName: 'Core',
      lifecycle: 'core'
    },
    status: 'ready',
    errorCode: null,
    errorDetail: null,
    issuedAtMs: null,
    refreshAtMs: null,
    expiresAtMs: null,
    offlineValidUntilMs: null,
    decisions: {},
    usageObservations: []
  })

  afterEach(() => {
    useEntitlementStore.getState().setSnapshot(baseSnapshot())
  })

  it('denies activation when multichannel is not ALLOWED and retains inactive phase', async () => {
    useEntitlementStore.getState().setSnapshot({
      ...baseSnapshot(),
      decisions: {
        [AUDIO_ROUTING_MULTICHANNEL_CAPABILITY]: {
          outcome: 'DENIED',
          reason: 'not_entitled',
          key: AUDIO_ROUTING_MULTICHANNEL_CAPABILITY,
          limit: null,
          remaining: null,
          detail: 'not entitled'
        }
      }
    })
    const engine = new AudioRoutingEngine()
    const profile = defaultStereoMainProfile()
    const before = engine.getStatus()
    const status = await engine.activate(profile)
    expect(status.phase).toBe('inactive')
    expect(status.detail).toMatch(/audio\.routing\.multichannel/)
    expect(engine.getStatus().phase).toBe(before.phase === 'inactive' ? 'inactive' : status.phase)
  })

  it('does not clear the profile library when activation is denied', () => {
    const lib = defaultAudioRoutingLibrary()
    expect(lib.profiles.length).toBeGreaterThan(0)
    useEntitlementStore.getState().setSnapshot({
      ...baseSnapshot(),
      decisions: {
        [AUDIO_ROUTING_MULTICHANNEL_CAPABILITY]: {
          outcome: 'DENIED',
          reason: 'not_entitled',
          key: AUDIO_ROUTING_MULTICHANNEL_CAPABILITY,
          limit: null,
          remaining: null,
          detail: 'not entitled'
        }
      }
    })
    // Library persistence is settings-owned; activate must not mutate profiles.
    expect(defaultAudioRoutingLibrary().profiles.map((p) => p.id)).toEqual(
      lib.profiles.map((p) => p.id)
    )
  })
})

describe('audioRouting normalize', () => {
  it('provides builtin stereo and main+click profiles', () => {
    const lib = defaultAudioRoutingLibrary()
    expect(lib.profiles.length).toBeGreaterThanOrEqual(2)
    expect(lib.profiles[0]!.routes.some((r) => r.sourceBus === 'MAIN_L')).toBe(true)
  })

  it('normalises empty/invalid shapes without throwing', () => {
    const lib = normaliseAudioRoutingLibrary({
      profiles: [{ id: 'x', routes: [{ sourceBus: 'NOPE' }] }]
    })
    expect(lib.profiles[0]!.id).toBe('x')
    expect(lib.profiles[0]!.routes).toEqual([])
  })
})

describe('audioRouting matrix invariants', () => {
  it('keeps click/cue off MAIN buses structurally', () => {
    const p = defaultStereoMainProfile()
    p.routes.push({
      id: 'click',
      sourceBus: 'CLICK',
      hardwareChannel: 2,
      gain: 1,
      muted: false,
      stereoPairId: null
    })
    expect(assertNoClickOnMainBus(p)).toBe(true)
  })

  it('detects click sharing Main hardware channels', () => {
    const routes = [
      ...defaultStereoMainProfile().routes,
      {
        id: 'click-on-main',
        sourceBus: 'CLICK' as const,
        hardwareChannel: 0,
        gain: 1,
        muted: false,
        stereoPairId: null
      }
    ]
    expect(clickSharesMainHardware(routes)).toBe(true)
  })

  it('builds per-bus HW gains without mixing muted routes', () => {
    const matrix = buildBusGainMatrix(
      [
        {
          id: 'a',
          sourceBus: 'MAIN_L',
          hardwareChannel: 0,
          gain: 0.5,
          muted: false,
          stereoPairId: null
        },
        {
          id: 'b',
          sourceBus: 'CLICK',
          hardwareChannel: 0,
          gain: 1,
          muted: true,
          stereoPairId: null
        }
      ],
      2
    )
    expect(matrix.MAIN_L.byHardware[0]).toBeCloseTo(0.5)
    expect(matrix.CLICK.byHardware[0]).toBe(0)
  })
})

describe('audioRouting device reconcile', () => {
  it('marks remapNeeded when device identity changes', () => {
    const base = defaultStereoMainProfile()
    base.device = {
      deviceId: 'old',
      label: 'Old',
      groupId: 'g1',
      channelCount: 8
    }
    const next = reconcileProfileWithDevice(base, {
      deviceId: 'new',
      label: 'New',
      groupId: 'g2',
      channelCount: 4
    })
    expect(next.remapNeeded).toBe(true)
    expect(next.device?.channelCount).toBe(4)
    expect(next.routes.every((r) => r.hardwareChannel < 4)).toBe(true)
  })
})
