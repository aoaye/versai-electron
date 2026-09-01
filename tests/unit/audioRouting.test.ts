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

describe('audioRouting capability', () => {
  it('exports stable key', () => {
    expect(AUDIO_ROUTING_MULTICHANNEL_CAPABILITY).toBe('audio.routing.multichannel')
  })

  it('soft-gates activation', () => {
    expect(isAudioRoutingActivationAllowed(true)).toBe(true)
    expect(isAudioRoutingActivationAllowed(false)).toBe(false)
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
