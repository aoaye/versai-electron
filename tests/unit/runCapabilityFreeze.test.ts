jest.mock('../../src/main/entitlements/entitlementService', () => ({
  getEntitlementSnapshot: jest.fn()
}))

jest.mock('../../src/db/repositories/serviceEventRepository', () => ({
  persistRunCapabilitySnapshot: jest.fn()
}))

import { getEntitlementSnapshot } from '../../src/main/entitlements/entitlementService'
import { persistRunCapabilitySnapshot } from '../../src/db/repositories/serviceEventRepository'
import {
  bindRunCapabilityFreeze,
  getActiveRunCapabilitySnapshot,
  isStickyAllowed,
  refreshRunCapabilityDeferredFromCurrent,
  releaseRunCapabilityFreeze
} from '../../src/main/entitlements/runCapabilityFreeze'
import {
  isCapabilityAllowedForLiveSession,
  requireCapabilityForLiveSession,
  requireCapabilityNow
} from '../../src/main/entitlements/capabilityGate'
import { NDI_INTEGRATION_CAPABILITY } from '../../src/shared/ndi'
import { STAGE_MULTI_PROFILE_CAPABILITY } from '../../src/shared/stageProfiles'
import type { ServiceRun } from '../../src/shared/serviceEvents'
import type { PublicEntitlementSnapshot } from '../../src/shared/entitlements'
import { emptyEntitlementSubjectContext } from '../../src/shared/entitlements'
import { CapabilityDeniedError } from '../../src/shared/capabilities/enforce'

function basePublic(overrides?: Partial<PublicEntitlementSnapshot>): PublicEntitlementSnapshot {
  return {
    resolveGeneration: 1,
    providerKind: 'fixture',
    context: emptyEntitlementSubjectContext(),
    catalogueRevision: 'core@1',
    product: {
      productId: 'product:production-pro',
      displayName: 'Pro',
      lifecycle: 'active'
    },
    status: 'ready',
    errorCode: null,
    errorDetail: null,
    issuedAtMs: 1_000,
    refreshAtMs: null,
    expiresAtMs: 2_000,
    offlineValidUntilMs: null,
    decisions: {
      [NDI_INTEGRATION_CAPABILITY]: {
        outcome: 'ALLOWED',
        reason: 'allowed',
        key: NDI_INTEGRATION_CAPABILITY,
        limit: null,
        remaining: null,
        detail: ''
      },
      [STAGE_MULTI_PROFILE_CAPABILITY]: {
        outcome: 'ALLOWED',
        reason: 'allowed',
        key: STAGE_MULTI_PROFILE_CAPABILITY,
        limit: null,
        remaining: null,
        detail: ''
      }
    },
    usageObservations: [],
    ...overrides
  }
}

function makeRun(partial?: Partial<ServiceRun>): ServiceRun {
  return {
    id: 'run-1',
    planId: null,
    title: 'Test',
    startedAt: new Date(1_000),
    endedAt: null,
    startSource: 'EXPLICIT',
    status: 'ACTIVE',
    createdAt: new Date(1_000),
    capabilitySnapshot: null,
    ...partial
  }
}

describe('run capability freeze (VRS-188)', () => {
  beforeEach(() => {
    releaseRunCapabilityFreeze()
    jest.clearAllMocks()
    ;(getEntitlementSnapshot as jest.Mock).mockReturnValue(basePublic())
  })

  afterEach(() => {
    releaseRunCapabilityFreeze()
  })

  it('binds exactly one immutable snapshot and records explicit preflight completed', () => {
    const snap = bindRunCapabilityFreeze(makeRun(), { capturedAtMs: 1_500 })
    expect(snap.serviceRunId).toBe('run-1')
    expect(snap.preflight.completed).toBe(true)
    expect(snap.decisions[NDI_INTEGRATION_CAPABILITY]?.outcome).toBe('ALLOWED')
    expect(persistRunCapabilitySnapshot).toHaveBeenCalledWith('run-1', snap)
    expect(getActiveRunCapabilitySnapshot()?.capturedAtMs).toBe(1_500)
    expect(() => bindRunCapabilityFreeze(makeRun({ id: 'run-2' }))).toThrow(/already active/)
  })

  it('records preflight.completed false for fallback start sources', () => {
    const snap = bindRunCapabilityFreeze(makeRun({ startSource: 'FIRST_LIVE' }))
    expect(snap.preflight.completed).toBe(false)
  })

  it('sticky-allows live session after current decisions deny mid-run', () => {
    bindRunCapabilityFreeze(makeRun())
    ;(getEntitlementSnapshot as jest.Mock).mockReturnValue(
      basePublic({
        decisions: {
          [NDI_INTEGRATION_CAPABILITY]: {
            outcome: 'DENIED',
            reason: 'not_entitled',
            key: NDI_INTEGRATION_CAPABILITY,
            limit: null,
            remaining: null,
            detail: 'expired'
          }
        }
      })
    )
    expect(isCapabilityAllowedForLiveSession(NDI_INTEGRATION_CAPABILITY)).toBe(true)
    expect(() => requireCapabilityForLiveSession(NDI_INTEGRATION_CAPABILITY)).not.toThrow()
    expect(() => requireCapabilityNow(NDI_INTEGRATION_CAPABILITY)).toThrow(CapabilityDeniedError)

    const deferred = refreshRunCapabilityDeferredFromCurrent({
      [NDI_INTEGRATION_CAPABILITY]: {
        outcome: 'DENIED',
        reason: 'not_entitled',
        key: NDI_INTEGRATION_CAPABILITY,
        limit: null,
        remaining: null,
        detail: 'expired'
      }
    })
    expect(deferred?.keys).toContain(NDI_INTEGRATION_CAPABILITY)
  })

  it('releases freeze so premium gates use current only', () => {
    bindRunCapabilityFreeze(makeRun())
    releaseRunCapabilityFreeze()
    expect(getActiveRunCapabilitySnapshot()).toBeNull()
    ;(getEntitlementSnapshot as jest.Mock).mockReturnValue(
      basePublic({
        decisions: {
          [NDI_INTEGRATION_CAPABILITY]: {
            outcome: 'DENIED',
            reason: 'not_entitled',
            key: NDI_INTEGRATION_CAPABILITY,
            limit: null,
            remaining: null,
            detail: 'expired'
          }
        }
      })
    )
    expect(isCapabilityAllowedForLiveSession(NDI_INTEGRATION_CAPABILITY)).toBe(false)
  })

  it('after release, sticky-allow no longer keeps NDI when current is DENIED', () => {
    bindRunCapabilityFreeze(makeRun())
    ;(getEntitlementSnapshot as jest.Mock).mockReturnValue(
      basePublic({
        decisions: {
          [NDI_INTEGRATION_CAPABILITY]: {
            outcome: 'DENIED',
            reason: 'not_entitled',
            key: NDI_INTEGRATION_CAPABILITY,
            limit: null,
            remaining: null,
            detail: 'expired'
          }
        }
      })
    )
    expect(isCapabilityAllowedForLiveSession(NDI_INTEGRATION_CAPABILITY)).toBe(true)
    releaseRunCapabilityFreeze()
    expect(isCapabilityAllowedForLiveSession(NDI_INTEGRATION_CAPABILITY)).toBe(false)
  })

  it('records acknowledged warning ids from explicit preflight', () => {
    const snap = bindRunCapabilityFreeze(makeRun(), {
      preflight: {
        completed: true,
        acknowledgedWarningIds: ['displays.audience.unassigned', 'ndi.capability']
      }
    })
    expect(snap.preflight.completed).toBe(true)
    expect(snap.preflight.acknowledgedWarningIds).toEqual([
      'displays.audience.unassigned',
      'ndi.capability'
    ])
  })

  it('isStickyAllowed is true when either side is ALLOWED', () => {
    expect(
      isStickyAllowed(
        {
          outcome: 'ALLOWED',
          reason: 'allowed',
          key: 'x',
          limit: null,
          remaining: null,
          detail: ''
        },
        {
          outcome: 'DENIED',
          reason: 'not_entitled',
          key: 'x',
          limit: null,
          remaining: null,
          detail: ''
        }
      )
    ).toBe(true)
    expect(isStickyAllowed(null, null)).toBe(false)
  })
})
