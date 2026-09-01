import {
  CoreEntitlementProvider,
  FixtureEntitlementProvider,
  emptyEntitlementSubjectContext,
  toPublicEntitlementSnapshot,
  type EntitlementSnapshotEnvelope,
  type EntitlementSubjectContext
} from '../../src/shared/entitlements'
import {
  MAX_OFFLINE_GRACE_MS,
  computeOfflineDeadlineMs,
  detectClockRollback,
  generateEntitlementSigningKeyPair,
  signEntitlementEnvelope,
  verifyEntitlementEnvelope
} from '../../src/shared/entitlements/signing'
import {
  FIXTURE_PRODUCT_MAPPINGS,
  evaluateCapability,
  buildCapabilityCatalogue,
  type EntitlementGrant
} from '../../src/shared/capabilities'
import { NDI_INTEGRATION_CAPABILITY } from '../../src/shared/ndi'
import { STAGE_MULTI_PROFILE_CAPABILITY } from '../../src/shared/stageProfiles'
import {
  PREMIUM_SOFT_CAPABILITY_KEYS,
  VERIFICATION_CLOCK_POINTS,
  VERIFICATION_CONTEXTS,
  VERIFICATION_T0_MS,
  assertCoreKeysAllowed,
  assertPremiumDenied,
  buildCapabilityEnforcementAudit
} from '../helpers/entitlementVerificationMatrix'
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

function premiumGrants(): EntitlementGrant[] {
  const base =
    FIXTURE_PRODUCT_MAPPINGS.find((p) => p.productId === 'product:production-pro-fixture')
      ?.grants ?? []
  return [
    ...base,
    ...base.filter((g) => g.scope === 'user').map((g) => ({ ...g, scope: 'organization' as const }))
  ]
}

function unsignedEnvelope(
  context: EntitlementSubjectContext,
  over?: Partial<EntitlementSnapshotEnvelope>
): Omit<EntitlementSnapshotEnvelope, 'signature'> {
  return {
    formatVersion: 1,
    providerKind: 'hosted',
    issuer: 'versai:verify',
    subject: { ...context },
    catalogueRevision: 'verify@1',
    grants: premiumGrants(),
    issuedAtMs: VERIFICATION_T0_MS,
    refreshAtMs: VERIFICATION_T0_MS + 60_000,
    expiresAtMs: null,
    offlineValidUntilMs: VERIFICATION_T0_MS + MAX_OFFLINE_GRACE_MS,
    product: {
      productId: 'product:production-pro-fixture',
      displayName: 'Production Pro',
      lifecycle: 'active'
    },
    accessToken: 'secret-token-do-not-leak',
    ...over
  }
}

describe('entitlement verification matrix (VRS-190)', () => {
  it('fresh offline Core install allows Core and denies all premium soft keys', async () => {
    const provider = new CoreEntitlementProvider()
    const envelope = await provider.fetch({
      context: VERIFICATION_CONTEXTS.empty,
      clientVersion: '1.0.0',
      resolveGeneration: 1,
      signal: new AbortController().signal,
      nowMs: VERIFICATION_T0_MS
    })
    const snap = toPublicEntitlementSnapshot({
      resolveGeneration: 1,
      envelope,
      clientVersion: '1.0.0',
      nowMs: VERIFICATION_T0_MS
    })
    assertCoreKeysAllowed(snap.decisions)
    assertPremiumDenied(snap.decisions)
  })

  it('grace boundary: before/at/after deadline; rollback does not extend', () => {
    const { trustKey, privateKeyPem } = generateEntitlementSigningKeyPair('verify-key')
    const context = VERIFICATION_CONTEXTS.account
    const signed = signEntitlementEnvelope(unsignedEnvelope(context), {
      keyId: 'verify-key',
      privateKeyPem
    })

    const deadline = computeOfflineDeadlineMs(signed, MAX_OFFLINE_GRACE_MS)
    expect(deadline).toBe(VERIFICATION_CLOCK_POINTS.graceExact)

    expect(
      verifyEntitlementEnvelope({
        envelope: signed,
        trustStore: { keys: [trustKey] },
        expectedContext: context,
        nowMs: VERIFICATION_CLOCK_POINTS.graceMinus1,
        lastVerifiedWallMs: VERIFICATION_T0_MS
      }).ok
    ).toBe(true)

    // Policy: nowMs > deadline fails — exact deadline remains valid.
    expect(
      verifyEntitlementEnvelope({
        envelope: signed,
        trustStore: { keys: [trustKey] },
        expectedContext: context,
        nowMs: VERIFICATION_CLOCK_POINTS.graceExact,
        lastVerifiedWallMs: VERIFICATION_T0_MS
      }).ok
    ).toBe(true)

    expect(
      verifyEntitlementEnvelope({
        envelope: signed,
        trustStore: { keys: [trustKey] },
        expectedContext: context,
        nowMs: VERIFICATION_CLOCK_POINTS.gracePlus1,
        lastVerifiedWallMs: VERIFICATION_T0_MS
      }).ok
    ).toBe(false)

    expect(
      detectClockRollback({
        nowMs: VERIFICATION_CLOCK_POINTS.rollback,
        lastVerifiedWallMs: VERIFICATION_T0_MS
      })
    ).toBe(true)

    expect(
      verifyEntitlementEnvelope({
        envelope: signed,
        trustStore: { keys: [trustKey] },
        expectedContext: context,
        nowMs: VERIFICATION_CLOCK_POINTS.rollback,
        lastVerifiedWallMs: VERIFICATION_T0_MS
      }).ok
    ).toBe(false)
  })

  it('tampered / wrong-context / unknown-key envelopes never grant premium', () => {
    const { trustKey, privateKeyPem } = generateEntitlementSigningKeyPair('verify-key')
    const context = VERIFICATION_CONTEXTS.organization
    const signed = signEntitlementEnvelope(unsignedEnvelope(context), {
      keyId: 'verify-key',
      privateKeyPem
    })

    const grantTampered = {
      ...signed,
      grants: signed.grants.map((g) =>
        g.key === NDI_INTEGRATION_CAPABILITY ? { ...g, value: false } : g
      )
    }
    expect(
      verifyEntitlementEnvelope({
        envelope: grantTampered,
        trustStore: { keys: [trustKey] },
        expectedContext: context,
        nowMs: VERIFICATION_T0_MS + 1000
      }).ok
    ).toBe(false)

    const tamperedProduct = {
      ...signed,
      product: { ...signed.product, displayName: 'Hacked Pro' }
    }
    expect(
      verifyEntitlementEnvelope({
        envelope: tamperedProduct,
        trustStore: { keys: [trustKey] },
        expectedContext: context,
        nowMs: VERIFICATION_T0_MS + 1000
      }).ok
    ).toBe(false)

    expect(
      verifyEntitlementEnvelope({
        envelope: signed,
        trustStore: { keys: [trustKey] },
        expectedContext: VERIFICATION_CONTEXTS.device,
        nowMs: VERIFICATION_T0_MS + 1000
      }).ok
    ).toBe(false)

    expect(
      verifyEntitlementEnvelope({
        envelope: signed,
        trustStore: { keys: [{ ...trustKey, keyId: 'other-key' }] },
        expectedContext: context,
        nowMs: VERIFICATION_T0_MS + 1000
      }).ok
    ).toBe(false)
  })

  it('fixture lifecycle scenarios never remove Core keys', async () => {
    for (const scenario of [
      'core',
      'expired',
      'revoked_device',
      'role_restricted',
      'quota_limited',
      'payment_issue'
    ] as const) {
      const provider = new FixtureEntitlementProvider(scenario)
      const envelope = await provider.fetch({
        context: emptyEntitlementSubjectContext(),
        clientVersion: '1.0.0',
        resolveGeneration: 1,
        signal: new AbortController().signal,
        nowMs: VERIFICATION_T0_MS
      })
      const snap = toPublicEntitlementSnapshot({
        resolveGeneration: 1,
        envelope,
        clientVersion: '1.0.0',
        nowMs: VERIFICATION_T0_MS
      })
      assertCoreKeysAllowed(snap.decisions)
    }
  })

  it('old client fails closed on clientVersionMin without losing Core', () => {
    const catalogue = buildCapabilityCatalogue({
      capabilities: buildCapabilityCatalogue().capabilities.map((c) =>
        c.key === NDI_INTEGRATION_CAPABILITY ? { ...c, clientVersionMin: '9.0.0' } : c
      )
    })
    const grants = premiumGrants()
    const core = evaluateCapability({
      catalogue,
      grants,
      key: 'core.authoring.slides',
      context: {
        scope: 'user',
        subjectId: 'acct',
        clientVersion: '1.0.0',
        nowMs: VERIFICATION_T0_MS
      }
    })
    expect(core.outcome).toBe('ALLOWED')

    const premium = evaluateCapability({
      catalogue,
      grants,
      key: NDI_INTEGRATION_CAPABILITY,
      context: {
        scope: 'user',
        subjectId: 'acct',
        clientVersion: '1.0.0',
        nowMs: VERIFICATION_T0_MS
      }
    })
    expect(premium.outcome).toBe('DENIED')
    expect(premium.reason).toBe('unsupported_client')

    const unknown = evaluateCapability({
      catalogue,
      grants,
      key: 'future.premium.widget',
      context: {
        scope: 'user',
        subjectId: 'acct',
        clientVersion: '1.0.0',
        nowMs: VERIFICATION_T0_MS
      }
    })
    expect(unknown.outcome).not.toBe('ALLOWED')
  })

  it('downgrade fixtures retain premium structures while gating new activation', () => {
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
    expect(canEnableAnotherRoute(routes, false)).toBe(false)

    const ndi = normalizeNdiOutputSettings({
      enabled: true,
      sourceName: 'Pro Sanctuary',
      startOnEnable: true
    })
    expect(ndi.sourceName).toBe('Pro Sanctuary')
    expect(isNdiStartAllowed(false)).toBe(false)

    const lib = normaliseAudioRoutingLibrary(defaultAudioRoutingLibrary())
    expect(normaliseAudioRoutingLibrary(lib).profiles.map((p) => p.id)).toEqual(
      lib.profiles.map((p) => p.id)
    )
    expect(isAudioRoutingActivationAllowed(false)).toBe(false)
  })

  it('enforcement audit covers every catalogue capability key', () => {
    const catalogue = buildCapabilityCatalogue()
    const audit = buildCapabilityEnforcementAudit()
    const audited = new Set(audit.map((r) => r.key))
    for (const def of catalogue.capabilities) {
      expect(audited.has(def.key)).toBe(true)
    }
    for (const row of audit) {
      if (!row.coreFree) {
        expect(row.layers.length).toBeGreaterThan(0)
        expect(row.notes.length).toBeGreaterThan(0)
      }
    }
    for (const key of [
      NDI_INTEGRATION_CAPABILITY,
      STAGE_MULTI_PROFILE_CAPABILITY,
      'audio.routing.multichannel'
    ] as const) {
      const row = audit.find((r) => r.key === key)
      expect(
        row?.layers.some((l) => l === 'main_require' || l === 'ipc' || l === 'renderer_ux')
      ).toBe(true)
    }
    expect(PREMIUM_SOFT_CAPABILITY_KEYS.length).toBeGreaterThan(0)
  })
})
