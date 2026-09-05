/**
 * Sticky mid-run automation allow via existing VRS-188 freeze (VRS-237).
 * Freeze ALLOWED then deny current — live session still allows.
 */

jest.mock('../../../src/main/entitlements/entitlementService', () => ({
  getEntitlementSnapshot: jest.fn()
}))

jest.mock('../../../src/db/repositories/serviceEventRepository', () => ({
  persistRunCapabilitySnapshot: jest.fn()
}))

import { getEntitlementSnapshot } from '../../../src/main/entitlements/entitlementService'
import {
  bindRunCapabilityFreeze,
  releaseRunCapabilityFreeze
} from '../../../src/main/entitlements/runCapabilityFreeze'
import { isCapabilityAllowedForLiveSession } from '../../../src/main/entitlements/capabilityGate'
import {
  MIDI_INTEGRATION_CAPABILITY,
  LIGHTING_INTEGRATION_CAPABILITY,
  TIMECODE_CUES_INTEGRATION_CAPABILITY
} from '../../../src/shared/capabilities'
import type { ServiceRun } from '../../../src/shared/serviceEvents'
import type { PublicEntitlementSnapshot } from '../../../src/shared/entitlements'
import { emptyEntitlementSubjectContext } from '../../../src/shared/entitlements'

function allowed(key: string): {
  outcome: 'ALLOWED'
  reason: 'allowed'
  key: string
  limit: null
  remaining: null
  detail: string
} {
  return {
    outcome: 'ALLOWED' as const,
    reason: 'allowed' as const,
    key,
    limit: null,
    remaining: null,
    detail: ''
  }
}

function denied(key: string): {
  outcome: 'DENIED'
  reason: 'not_entitled'
  key: string
  limit: null
  remaining: null
  detail: string
} {
  return {
    outcome: 'DENIED' as const,
    reason: 'not_entitled' as const,
    key,
    limit: null,
    remaining: null,
    detail: 'expired'
  }
}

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
      [MIDI_INTEGRATION_CAPABILITY]: allowed(MIDI_INTEGRATION_CAPABILITY),
      [LIGHTING_INTEGRATION_CAPABILITY]: allowed(LIGHTING_INTEGRATION_CAPABILITY),
      [TIMECODE_CUES_INTEGRATION_CAPABILITY]: allowed(TIMECODE_CUES_INTEGRATION_CAPABILITY)
    },
    usageObservations: [],
    ...overrides
  }
}

function makeRun(): ServiceRun {
  return {
    id: 'run-automation-sticky',
    planId: null,
    title: 'Automation sticky',
    startedAt: new Date(1_000),
    endedAt: null,
    startSource: 'EXPLICIT',
    status: 'ACTIVE',
    createdAt: new Date(1_000),
    capabilitySnapshot: null
  }
}

describe('automation sticky capability (VRS-237 / VRS-188)', () => {
  beforeEach(() => {
    releaseRunCapabilityFreeze()
    jest.clearAllMocks()
    ;(getEntitlementSnapshot as jest.Mock).mockReturnValue(basePublic())
  })

  afterEach(() => {
    releaseRunCapabilityFreeze()
  })

  it('keeps MIDI/lighting/cues allowed mid-run after current decisions deny', () => {
    bindRunCapabilityFreeze(makeRun(), { capturedAtMs: 1_500 })
    ;(getEntitlementSnapshot as jest.Mock).mockReturnValue(
      basePublic({
        decisions: {
          [MIDI_INTEGRATION_CAPABILITY]: denied(MIDI_INTEGRATION_CAPABILITY),
          [LIGHTING_INTEGRATION_CAPABILITY]: denied(LIGHTING_INTEGRATION_CAPABILITY),
          [TIMECODE_CUES_INTEGRATION_CAPABILITY]: denied(TIMECODE_CUES_INTEGRATION_CAPABILITY)
        }
      })
    )

    expect(isCapabilityAllowedForLiveSession(MIDI_INTEGRATION_CAPABILITY)).toBe(true)
    expect(isCapabilityAllowedForLiveSession(LIGHTING_INTEGRATION_CAPABILITY)).toBe(true)
    expect(isCapabilityAllowedForLiveSession(TIMECODE_CUES_INTEGRATION_CAPABILITY)).toBe(true)
  })
})
