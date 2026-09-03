import {
  FIXTURE_ENTITLEMENT_SCENARIOS,
  FixtureEntitlementProvider,
  assertUsageObservationSafe,
  canSelfManageBilling,
  formatEntitlementLifecycleLabel,
  formatEntitlementOperationalLabel,
  isEstimatedUsage,
  resolveEntitlementOperationalState,
  summarizeEntitlementSnapshot,
  validateSafeExternalUrl,
  type EntitlementLifecycleState,
  type UsageObservation
} from '../../src/shared/entitlements'
import { emptyEntitlementSubjectContext } from '../../src/shared/entitlements'
import { buildProductionPreflightReport } from '../../src/shared/preflight'
import type { ProductionPreflightContext } from '../../src/shared/preflight'
import { STAGE_ROUTE_FORMAT_VERSION, PRIMARY_STAGE_ROUTE_ID } from '../../src/shared/stageRoutes'

describe('validateSafeExternalUrl (VRS-189)', () => {
  it('accepts HTTPS allowlisted hosts', () => {
    expect(validateSafeExternalUrl('https://account.versai.app/manage').ok).toBe(true)
    expect(validateSafeExternalUrl('https://www.versai.app/plan').ok).toBe(true)
  })

  it('rejects http, credentials, and non-allowlisted hosts', () => {
    expect(validateSafeExternalUrl('http://account.versai.app/x')).toEqual({
      ok: false,
      reason: 'https_required'
    })
    expect(validateSafeExternalUrl('https://evil.example/x')).toEqual({
      ok: false,
      reason: 'host_not_allowlisted'
    })
    expect(validateSafeExternalUrl('https://user:pass@account.versai.app/x')).toEqual({
      ok: false,
      reason: 'credentials_forbidden'
    })
    expect(validateSafeExternalUrl('')).toEqual({ ok: false, reason: 'empty' })
  })
})

describe('lifecycle labels (VRS-189)', () => {
  const expected: Record<EntitlementLifecycleState, string> = {
    core: 'Core (local)',
    trial: 'Trial',
    active: 'Active',
    payment_issue: 'Payment issue',
    grace: 'Grace period',
    expired: 'Expired',
    revoked_device: 'Device revoked',
    role_restricted: 'Role restricted',
    quota_limited: 'Quota limited'
  }

  it('maps every lifecycle to a distinct label', () => {
    const labels = new Set<string>()
    for (const [state, label] of Object.entries(expected)) {
      expect(formatEntitlementLifecycleLabel(state as EntitlementLifecycleState)).toBe(label)
      labels.add(label)
    }
    expect(labels.size).toBe(Object.keys(expected).length)
  })

  it('maps offline and stale operational states distinctly', () => {
    expect(
      formatEntitlementOperationalLabel(
        resolveEntitlementOperationalState(
          { status: 'ready', errorCode: 'needs_online', refreshAtMs: 2_000 },
          1_500
        )
      )
    ).toBe('Offline (cached)')
    expect(
      formatEntitlementOperationalLabel(
        resolveEntitlementOperationalState(
          { status: 'ready', errorCode: null, refreshAtMs: 1_000 },
          2_000
        )
      )
    ).toBe('Stale (refresh overdue)')
    expect(
      formatEntitlementOperationalLabel(
        resolveEntitlementOperationalState(
          { status: 'ready', errorCode: null, refreshAtMs: 3_000 },
          2_000
        )
      )
    ).toBe('Ready (online)')
  })

  it('fixture scenarios produce distinct lifecycle display metadata', async () => {
    const seen = new Set<string>()
    for (const scenario of FIXTURE_ENTITLEMENT_SCENARIOS) {
      const provider = new FixtureEntitlementProvider(scenario)
      const envelope = await provider.fetch({
        context: emptyEntitlementSubjectContext(),
        clientVersion: '1.0.0',
        resolveGeneration: 1,
        signal: new AbortController().signal,
        nowMs: 1_000_000
      })
      const label = formatEntitlementLifecycleLabel(envelope.product.lifecycle)
      seen.add(`${envelope.product.lifecycle}:${label}`)
      if (scenario === 'role_restricted') {
        expect(envelope.product.billingManagedBy).toBe('organization')
        expect(canSelfManageBilling(envelope.product)).toBe(false)
      }
      if (scenario === 'production_pro') {
        expect(canSelfManageBilling(envelope.product)).toBe(true)
        expect(envelope.product.manageUrl).toMatch(/^https:\/\//)
      }
    }
    expect(seen.size).toBe(FIXTURE_ENTITLEMENT_SCENARIOS.length)
  })
})

describe('usage observations privacy (VRS-189)', () => {
  it('accepts meter-only shapes', () => {
    const obs: UsageObservation = {
      meterId: 'ai.remote',
      periodStartMs: 1,
      periodEndMs: null,
      quantity: 3,
      unit: 'requests',
      limit: 100,
      source: 'authoritative',
      observedAtMs: 2,
      freshUntilMs: 3
    }
    expect(() => assertUsageObservationSafe(obs)).not.toThrow()
    expect(isEstimatedUsage({ ...obs, source: 'estimated' })).toBe(true)
  })

  it('rejects content-like field names in serialized observation', () => {
    expect(() =>
      assertUsageObservationSafe({
        meterId: 'ai.remote',
        periodStartMs: 1,
        periodEndMs: null,
        quantity: 1,
        unit: 'prompt',
        limit: null,
        source: 'estimated',
        observedAtMs: 1,
        freshUntilMs: null
      })
    ).toThrow(/content-derived/)
  })
})

describe('preflight entitlement enrichment (VRS-189)', () => {
  function baseCtx(overrides?: Partial<ProductionPreflightContext>): ProductionPreflightContext {
    return {
      nowMs: 1_000_000,
      stageRoutes: {
        formatVersion: STAGE_ROUTE_FORMAT_VERSION,
        routes: [
          {
            id: PRIMARY_STAGE_ROUTE_ID,
            name: 'Stage',
            profileId: 'builtin:stage-confidence',
            enabled: true,
            displayId: 1,
            bindingStatus: 'available'
          }
        ]
      },
      stageEnabled: true,
      audienceDisplayAssigned: true,
      audienceEnabled: true,
      ndiConfigured: false,
      ndiStatus: null,
      audioConfigured: false,
      audioStatus: null,
      recordingEnabledDefault: false,
      recordingRetentionDays: 30,
      recordingMaxGb: 20,
      recordingUsedBytes: null,
      recordingStorageWritable: true,
      transcriptRetentionMode: 'OFF',
      transcriptRetentionDays: 30,
      timecodeConfigured: false,
      timecodeLocked: null,
      decisions: {},
      ...overrides
    }
  }

  it('includes product lifecycle and offline deadline in entitlements.snapshot detail', () => {
    const report = buildProductionPreflightReport(
      baseCtx({
        entitlementSnapshot: {
          product: {
            productId: 'product:production-pro-fixture',
            displayName: 'Production Pro trial (fixture)',
            lifecycle: 'trial',
            billingManagedBy: 'self',
            manageUrl: 'https://account.versai.app/manage'
          },
          status: 'ready',
          errorCode: null,
          errorDetail: null,
          issuedAtMs: 900_000,
          refreshAtMs: 950_000,
          offlineValidUntilMs: 2_000_000,
          context: {
            accountId: 'acct-1',
            organizationId: null,
            locationId: null,
            deviceId: 'dev-1'
          }
        }
      })
    )
    const row = report.results.find((r) => r.id === 'entitlements.snapshot')
    expect(row).toBeTruthy()
    expect(row?.title).toContain('Production Pro trial')
    expect(row?.detail).toContain('Trial')
    expect(row?.detail).toContain('acct-1')
    expect(
      summarizeEntitlementSnapshot(
        {
          product: {
            productId: 'x',
            displayName: 'Y',
            lifecycle: 'role_restricted',
            billingManagedBy: 'organization'
          },
          status: 'ready',
          errorCode: null,
          errorDetail: null,
          issuedAtMs: null,
          refreshAtMs: null,
          offlineValidUntilMs: null,
          context: emptyEntitlementSubjectContext()
        },
        1_000_000
      )
    ).toMatch(/organization administrator/i)
  })

  it('warns on payment_issue lifecycle without blocking core', () => {
    const report = buildProductionPreflightReport(
      baseCtx({
        entitlementSnapshot: {
          product: {
            productId: 'p',
            displayName: 'Pro',
            lifecycle: 'payment_issue'
          },
          status: 'ready',
          errorCode: null,
          errorDetail: null,
          issuedAtMs: null,
          refreshAtMs: null,
          offlineValidUntilMs: null,
          context: emptyEntitlementSubjectContext()
        }
      })
    )
    const row = report.results.find((r) => r.id === 'entitlements.snapshot')
    expect(row?.severity).toBe('warning')
    expect(row?.blockingCore).toBe(false)
  })

  it('warns on offline cached and stale operational states', () => {
    const offline = buildProductionPreflightReport(
      baseCtx({
        nowMs: 1_000_000,
        entitlementSnapshot: {
          product: { productId: 'p', displayName: 'Pro', lifecycle: 'active' },
          status: 'ready',
          errorCode: 'needs_online',
          errorDetail: 'Serving last verified entitlement snapshot while offline',
          issuedAtMs: 900_000,
          refreshAtMs: 950_000,
          offlineValidUntilMs: 2_000_000,
          context: emptyEntitlementSubjectContext()
        }
      })
    )
    expect(offline.results.find((r) => r.id === 'entitlements.snapshot')?.severity).toBe('warning')
    expect(offline.results.find((r) => r.id === 'entitlements.snapshot')?.detail).toMatch(
      /Offline \(cached\)/
    )

    const stale = buildProductionPreflightReport(
      baseCtx({
        nowMs: 2_000_000,
        entitlementSnapshot: {
          product: { productId: 'p', displayName: 'Pro', lifecycle: 'active' },
          status: 'ready',
          errorCode: null,
          errorDetail: null,
          issuedAtMs: 900_000,
          refreshAtMs: 1_000_000,
          offlineValidUntilMs: 3_000_000,
          context: emptyEntitlementSubjectContext()
        }
      })
    )
    expect(stale.results.find((r) => r.id === 'entitlements.snapshot')?.severity).toBe('warning')
    expect(stale.results.find((r) => r.id === 'entitlements.snapshot')?.detail).toMatch(
      /Stale \(refresh overdue\)/
    )
  })
})
