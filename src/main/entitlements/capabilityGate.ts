import {
  explainCapabilityDecision,
  isCapabilityDecisionAllowed,
  requireCapability,
  type CapabilityExplanation
} from '../../shared/capabilities/enforce'
import type { CapabilityKey, EntitlementDecision } from '../../shared/capabilities/types'
import { getEntitlementSnapshot } from './entitlementService'
import { getFrozenDecision, isStickyAllowed } from './runCapabilityFreeze'

export function getCapabilityDecision(key: CapabilityKey): EntitlementDecision | null {
  const snap = getEntitlementSnapshot()
  return snap.decisions[key] ?? null
}

export function isCapabilityAllowedNow(key: CapabilityKey): boolean {
  return isCapabilityDecisionAllowed(getCapabilityDecision(key))
}

/**
 * Live-session effective allow (VRS-188): sticky ALLOWED from ACTIVE run freeze
 * or current decision. Use for NDI keep-alive, Stage reopen, audio re-activate.
 */
export function isCapabilityAllowedForLiveSession(key: CapabilityKey): boolean {
  return isStickyAllowed(getFrozenDecision(key), getCapabilityDecision(key))
}

export function explainCapabilityNow(key: CapabilityKey): CapabilityExplanation {
  const decision = getCapabilityDecision(key) ?? {
    outcome: 'UNKNOWN' as const,
    reason: 'unknown_key' as const,
    key,
    limit: null,
    remaining: null,
    detail: 'Capability decision unavailable'
  }
  return explainCapabilityDecision(decision)
}

export function requireCapabilityNow(key: CapabilityKey): EntitlementDecision {
  return requireCapability(key, getCapabilityDecision(key))
}

/**
 * Require capability for live continuity paths. Prefer frozen ALLOWED, else current.
 */
export function requireCapabilityForLiveSession(key: CapabilityKey): EntitlementDecision {
  const frozen = getFrozenDecision(key)
  if (frozen?.outcome === 'ALLOWED') return frozen
  return requireCapability(key, getCapabilityDecision(key))
}
