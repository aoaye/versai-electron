import {
  assertPublicSnapshotSafe,
  assertUsageObservationSafe,
  emptyEntitlementSubjectContext,
  toPublicEntitlementSnapshot,
  CoreEntitlementProvider,
  FixtureEntitlementProvider,
  type UsageObservation
} from '../../src/shared/entitlements'
import {
  explainCapabilityDecision,
  toIpcCapabilityError
} from '../../src/shared/capabilities/enforce'
import { NDI_INTEGRATION_CAPABILITY } from '../../src/shared/ndi'
import { assertNoPrivacyLeak, VERIFICATION_T0_MS } from '../helpers/entitlementVerificationMatrix'

describe('entitlement privacy corpus (VRS-190)', () => {
  it('public Core and fixture snapshots never leak tokens or content identifiers', async () => {
    for (const scenario of ['core', 'production_pro', 'role_restricted'] as const) {
      const provider =
        scenario === 'core'
          ? new CoreEntitlementProvider()
          : new FixtureEntitlementProvider(scenario)
      const envelope = await provider.fetch({
        context: {
          ...emptyEntitlementSubjectContext(),
          accountId: 'acct-privacy'
        },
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
      assertPublicSnapshotSafe(snap)
      assertNoPrivacyLeak(JSON.stringify(snap), `public:${scenario}`)
    }
  })

  it('usage observations reject content-derived shapes and pass meter-only shapes', () => {
    const ok: UsageObservation = {
      meterId: 'ai.remote',
      periodStartMs: 1,
      periodEndMs: null,
      quantity: 2,
      unit: 'requests',
      limit: 100,
      source: 'cached',
      observedAtMs: 3,
      freshUntilMs: 4
    }
    expect(() => assertUsageObservationSafe(ok)).not.toThrow()
    assertNoPrivacyLeak(JSON.stringify(ok), 'usage-ok')

    expect(() =>
      assertUsageObservationSafe({
        ...ok,
        unit: 'transcript_chunks'
      })
    ).toThrow(/content-derived/)
  })

  it('capability-denied IPC error payloads contain no tokens or private content keys', () => {
    const explanation = explainCapabilityDecision({
      outcome: 'DENIED',
      reason: 'not_entitled',
      key: NDI_INTEGRATION_CAPABILITY,
      limit: null,
      remaining: null,
      detail: 'NDI not entitled'
    })
    const ipcError = toIpcCapabilityError(explanation)
    assertNoPrivacyLeak(JSON.stringify(ipcError), 'ipc-capability-denied')
    expect(ipcError.code).toBe('CAPABILITY_DENIED')
  })
})
