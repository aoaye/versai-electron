import {
  AUDIO_ROUTING_MULTICHANNEL_CAPABILITY,
  CAPABILITY_CATALOGUE_FORMAT_VERSION,
  CORE_FREE_CAPABILITY_KEYS,
  FIXTURE_PRODUCT_MAPPINGS,
  NDI_INTEGRATION_CAPABILITY,
  STAGE_MULTI_PROFILE_CAPABILITY,
  buildCapabilityCatalogue,
  evaluateCapability,
  isCapabilityAllowed,
  isCoreFreeCapabilityKey,
  mergeCatalogueWithCoreBaseline,
  type EntitlementContext,
  type EntitlementGrant
} from '../../src/shared/capabilities'

const baseContext = (over?: Partial<EntitlementContext>): EntitlementContext => ({
  scope: 'user',
  subjectId: null,
  clientVersion: '1.0.0',
  nowMs: 1_700_000_000_000,
  ...over
})

describe('capability catalogue fixtures', () => {
  it('uses a versioned catalogue without plan-name branching fields', () => {
    const cat = buildCapabilityCatalogue()
    expect(cat.formatVersion).toBe(CAPABILITY_CATALOGUE_FORMAT_VERSION)
    expect(JSON.stringify(cat)).not.toMatch(/isPro|Production Pro|sku|price/i)
  })

  it('includes Epic 33 soft keys and representative future keys', () => {
    const keys = buildCapabilityCatalogue().capabilities.map((c) => c.key)
    expect(keys).toContain(STAGE_MULTI_PROFILE_CAPABILITY)
    expect(keys).toContain(NDI_INTEGRATION_CAPABILITY)
    expect(keys).toContain(AUDIO_ROUTING_MULTICHANNEL_CAPABILITY)
    expect(keys).toContain('ai.local.transcription')
    expect(keys).toContain('cloud.collaboration.projects')
    expect(keys).toContain('organization.publishing')
    expect(keys).toContain('ai.remote.allowance')
  })

  it('classifies authoring, local playback/recovery, and emergency Live as Core Free', () => {
    for (const key of CORE_FREE_CAPABILITY_KEYS) {
      expect(isCoreFreeCapabilityKey(key)).toBe(true)
      const def = buildCapabilityCatalogue().capabilities.find((c) => c.key === key)
      expect(def?.coreFree).toBe(true)
    }
  })
})

describe('evaluateCapability', () => {
  const catalogue = buildCapabilityCatalogue()

  it('always allows Core Free baseline even without grants', () => {
    const d = evaluateCapability({
      catalogue,
      grants: [],
      key: 'core.live.blackout',
      context: baseContext()
    })
    expect(d.outcome).toBe('ALLOWED')
    expect(d.reason).toBe('core_baseline')
  })

  it('fails closed on unknown premium keys', () => {
    const d = evaluateCapability({
      catalogue,
      grants: [],
      key: 'premium.unknown.feature',
      context: baseContext()
    })
    expect(d.outcome).toBe('UNKNOWN')
    expect(d.reason).toBe('unknown_key')
  })

  it('denies premium when not entitled', () => {
    const d = evaluateCapability({
      catalogue,
      grants: [],
      key: NDI_INTEGRATION_CAPABILITY,
      context: baseContext()
    })
    expect(d.outcome).toBe('DENIED')
    expect(d.reason).toBe('not_entitled')
  })

  it('allows boolean grant when present', () => {
    const grants: EntitlementGrant[] = [
      {
        key: NDI_INTEGRATION_CAPABILITY,
        scope: 'user',
        subjectId: null,
        value: true,
        expiresAt: null
      }
    ]
    expect(
      isCapabilityAllowed({
        catalogue,
        grants,
        key: NDI_INTEGRATION_CAPABILITY,
        context: baseContext()
      })
    ).toBe(true)
  })

  it('denies on scope mismatch', () => {
    const d = evaluateCapability({
      catalogue,
      grants: [
        {
          key: 'organization.publishing',
          scope: 'organization',
          subjectId: 'org-1',
          value: true,
          expiresAt: null
        }
      ],
      key: 'organization.publishing',
      context: baseContext({ scope: 'user' })
    })
    expect(d.outcome).toBe('DENIED')
    expect(d.reason).toBe('scope_mismatch')
  })

  it('applies quantity limit precedence (highest wins)', () => {
    const d = evaluateCapability({
      catalogue,
      grants: [
        {
          key: 'outputs.stage.route_limit',
          scope: 'user',
          subjectId: null,
          value: 2,
          expiresAt: null
        },
        {
          key: 'outputs.stage.route_limit',
          scope: 'user',
          subjectId: null,
          value: 4,
          expiresAt: null
        }
      ],
      key: 'outputs.stage.route_limit',
      context: baseContext()
    })
    expect(d.outcome).toBe('ALLOWED')
    expect(d.limit).toBe(4)
  })

  it('denies consumable when quota exhausted', () => {
    const d = evaluateCapability({
      catalogue,
      grants: [
        {
          key: 'ai.remote.allowance',
          scope: 'user',
          subjectId: null,
          value: 2,
          expiresAt: null
        }
      ],
      key: 'ai.remote.allowance',
      context: baseContext(),
      requestedUnits: 5
    })
    expect(d.outcome).toBe('DENIED')
    expect(d.reason).toBe('quota_exhausted')
    expect(d.remaining).toBe(2)
  })

  it('denies expired grants', () => {
    const d = evaluateCapability({
      catalogue,
      grants: [
        {
          key: NDI_INTEGRATION_CAPABILITY,
          scope: 'user',
          subjectId: null,
          value: true,
          expiresAt: 1
        }
      ],
      key: NDI_INTEGRATION_CAPABILITY,
      context: baseContext({ nowMs: 100 })
    })
    expect(d.outcome).toBe('DENIED')
    expect(d.reason).toBe('expired')
  })

  it('denies unsupported client version', () => {
    const cat = buildCapabilityCatalogue({
      capabilities: [
        ...catalogue.capabilities.filter((c) => c.key !== NDI_INTEGRATION_CAPABILITY),
        {
          ...catalogue.capabilities.find((c) => c.key === NDI_INTEGRATION_CAPABILITY)!,
          clientVersionMin: '2.0.0'
        }
      ]
    })
    const d = evaluateCapability({
      catalogue: cat,
      grants: [
        {
          key: NDI_INTEGRATION_CAPABILITY,
          scope: 'user',
          subjectId: null,
          value: true,
          expiresAt: null
        }
      ],
      key: NDI_INTEGRATION_CAPABILITY,
      context: baseContext({ clientVersion: '1.0.0' })
    })
    expect(d.outcome).toBe('DENIED')
    expect(d.reason).toBe('unsupported_client')
  })
})

describe('mergeCatalogueWithCoreBaseline', () => {
  it('cannot remove Core Free via downloaded catalogue', () => {
    const poisoned = {
      formatVersion: 99,
      label: 'poison',
      capabilities: [
        {
          key: 'core.live.blackout',
          valueKind: 'boolean' as const,
          scopes: ['user'] as const,
          coreFree: false,
          clientVersionMin: null,
          clientVersionMax: null,
          unavailableBehaviour: 'deny' as const,
          description: 'stripped'
        }
      ]
    }
    const merged = mergeCatalogueWithCoreBaseline(poisoned)
    const blackout = merged.capabilities.find((c) => c.key === 'core.live.blackout')
    expect(blackout?.coreFree).toBe(true)
    expect(
      isCapabilityAllowed({
        catalogue: merged,
        grants: [],
        key: 'core.live.blackout',
        context: baseContext()
      })
    ).toBe(true)
  })

  it('accepts newer formatVersion fields forward-compatibly', () => {
    const merged = mergeCatalogueWithCoreBaseline({
      formatVersion: 99,
      label: 'future',
      capabilities: [
        {
          key: 'future.widget',
          valueKind: 'boolean',
          scopes: ['user'],
          coreFree: false,
          clientVersionMin: null,
          clientVersionMax: null,
          unavailableBehaviour: 'hide',
          description: 'Future'
        }
      ]
    })
    expect(merged.formatVersion).toBe(CAPABILITY_CATALOGUE_FORMAT_VERSION)
    expect(merged.capabilities.some((c) => c.key === 'future.widget')).toBe(true)
    expect(merged.capabilities.some((c) => c.key === 'core.authoring.slides')).toBe(true)
  })
})

describe('product mapping fixtures', () => {
  it('maps opaque product ids to grants without embedding plan conditionals', () => {
    expect(FIXTURE_PRODUCT_MAPPINGS.some((p) => p.productId === 'product:core-free')).toBe(true)
    expect(
      FIXTURE_PRODUCT_MAPPINGS.some((p) => p.productId === 'product:production-pro-fixture')
    ).toBe(true)
    const pro = FIXTURE_PRODUCT_MAPPINGS.find(
      (p) => p.productId === 'product:production-pro-fixture'
    )!
    expect(pro.grants.some((g) => g.key === NDI_INTEGRATION_CAPABILITY)).toBe(true)
  })
})
