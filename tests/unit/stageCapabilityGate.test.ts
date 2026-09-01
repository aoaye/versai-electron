jest.mock('../../src/main/windowManager', () => ({
  listOpenStageRouteIds: jest.fn(() => [])
}))

jest.mock('../../src/main/entitlements/capabilityGate', () => ({
  requireCapabilityForLiveSession: jest.fn()
}))

import { listOpenStageRouteIds } from '../../src/main/windowManager'
import { requireCapabilityForLiveSession } from '../../src/main/entitlements/capabilityGate'
import {
  assertStageMultiRouteAllowed,
  stageMultiRouteDeniedResponse
} from '../../src/main/entitlements/stageCapabilityGate'
import {
  CAPABILITY_DENIED_IPC_CODE,
  CapabilityDeniedError,
  explainCapabilityDecision
} from '../../src/shared/capabilities/enforce'
import { STAGE_MULTI_PROFILE_CAPABILITY } from '../../src/shared/stageProfiles'
import { PRIMARY_STAGE_ROUTE_ID } from '../../src/shared/stageRoutes'

describe('stageCapabilityGate (VRS-187)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(listOpenStageRouteIds as jest.Mock).mockReturnValue([])
    ;(requireCapabilityForLiveSession as jest.Mock).mockImplementation(() => {
      throw new CapabilityDeniedError(
        explainCapabilityDecision({
          outcome: 'UNKNOWN',
          reason: 'unknown_key',
          key: STAGE_MULTI_PROFILE_CAPABILITY,
          limit: null,
          remaining: null,
          detail: 'Capability decision unavailable'
        })
      )
    })
  })

  it('allows the first Stage route without multiProfile', () => {
    expect(() => assertStageMultiRouteAllowed(PRIMARY_STAGE_ROUTE_ID)).not.toThrow()
    expect(requireCapabilityForLiveSession).not.toHaveBeenCalled()
  })

  it('allows reopening an already-open route', () => {
    ;(listOpenStageRouteIds as jest.Mock).mockReturnValue([PRIMARY_STAGE_ROUTE_ID])
    expect(() => assertStageMultiRouteAllowed(PRIMARY_STAGE_ROUTE_ID)).not.toThrow()
    expect(requireCapabilityForLiveSession).not.toHaveBeenCalled()
  })

  it('rejects a second Stage route when multiProfile is not ALLOWED', () => {
    ;(listOpenStageRouteIds as jest.Mock).mockReturnValue([PRIMARY_STAGE_ROUTE_ID])
    ;(requireCapabilityForLiveSession as jest.Mock).mockImplementation(() => {
      throw new CapabilityDeniedError(
        explainCapabilityDecision({
          outcome: 'DENIED',
          reason: 'not_entitled',
          key: STAGE_MULTI_PROFILE_CAPABILITY,
          limit: null,
          remaining: null,
          detail: 'not entitled'
        })
      )
    })
    expect(() => assertStageMultiRouteAllowed('route:aux-2')).toThrow(CapabilityDeniedError)
  })

  it('treats a null decision as UNKNOWN (not a purchase CTA)', () => {
    ;(listOpenStageRouteIds as jest.Mock).mockReturnValue([PRIMARY_STAGE_ROUTE_ID])
    try {
      assertStageMultiRouteAllowed('route:aux-2')
      throw new Error('expected deny')
    } catch (err) {
      expect(err).toBeInstanceOf(CapabilityDeniedError)
      const denied = stageMultiRouteDeniedResponse(err)
      expect(denied?.error.code).toBe(CAPABILITY_DENIED_IPC_CODE)
      expect(denied?.error.capability.outcome).toBe('UNKNOWN')
      expect(denied?.error.capability.requiresConnectivity).toBe(true)
      expect(denied?.error.capability.upgradeUrl).toBeNull()
    }
  })

  it('allows a second route when multiProfile is ALLOWED', () => {
    ;(listOpenStageRouteIds as jest.Mock).mockReturnValue([PRIMARY_STAGE_ROUTE_ID])
    ;(requireCapabilityForLiveSession as jest.Mock).mockReturnValue({
      outcome: 'ALLOWED',
      reason: 'allowed',
      key: STAGE_MULTI_PROFILE_CAPABILITY,
      limit: null,
      remaining: null,
      detail: ''
    })
    expect(() => assertStageMultiRouteAllowed('route:aux-2')).not.toThrow()
  })
})
