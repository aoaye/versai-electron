/**
 * Domain capability enforcement helpers (VRS-187).
 * Renderer checks are UX-only; owning layers must call requireCapability.
 */

import { buildCapabilityCatalogue } from './catalogue'
import { isCoreFreeCapabilityKey } from './coreBaseline'
import type {
  CapabilityCatalogue,
  CapabilityDefinition,
  CapabilityKey,
  EntitlementDecision,
  EntitlementOutcome,
  EntitlementReasonCode
} from './types'

export const CAPABILITY_DENIED_IPC_CODE = 'CAPABILITY_DENIED' as const

export interface CapabilityExplanation {
  key: CapabilityKey
  label: string
  outcome: EntitlementOutcome
  reason: EntitlementReasonCode
  detail: string
  limit: number | null
  remaining: number | null
  /** True when the operator should go online / refresh (not "buy"). */
  requiresConnectivity: boolean
  requiresAdministrator: boolean
  /**
   * Optional manage/upgrade URL from a provider. Null when outcome is UNKNOWN
   * or connectivity-related — never a misleading purchase CTA.
   */
  upgradeUrl: string | null
  available: boolean
}

export class CapabilityDeniedError extends Error {
  readonly code = CAPABILITY_DENIED_IPC_CODE
  readonly explanation: CapabilityExplanation

  constructor(explanation: CapabilityExplanation) {
    super(explanation.detail || `Capability ${explanation.key} is not available`)
    this.name = 'CapabilityDeniedError'
    this.explanation = explanation
  }
}

const CONNECTIVITY_REASONS = new Set<EntitlementReasonCode>([
  'offline_lease',
  'temporary_unavailable',
  'unsupported_client'
])

const ADMIN_REASONS = new Set<EntitlementReasonCode>(['role', 'device_limit', 'region'])

function findDefinition(
  catalogue: CapabilityCatalogue,
  key: CapabilityKey
): CapabilityDefinition | undefined {
  return catalogue.capabilities.find((c) => c.key === key)
}

export function explainCapabilityDecision(
  decision: EntitlementDecision,
  options?: {
    catalogue?: CapabilityCatalogue
    upgradeUrl?: string | null
  }
): CapabilityExplanation {
  const catalogue = options?.catalogue ?? buildCapabilityCatalogue()
  const def = findDefinition(catalogue, decision.key)
  const label = def?.description ?? decision.key
  const requiresConnectivity =
    decision.outcome !== 'ALLOWED' &&
    (CONNECTIVITY_REASONS.has(decision.reason) ||
      decision.reason === 'unknown_key' ||
      decision.outcome === 'UNKNOWN')
  const requiresAdministrator = decision.outcome !== 'ALLOWED' && ADMIN_REASONS.has(decision.reason)

  let upgradeUrl: string | null = null
  if (
    decision.outcome === 'DENIED' &&
    decision.reason === 'not_entitled' &&
    !requiresConnectivity &&
    typeof options?.upgradeUrl === 'string' &&
    options.upgradeUrl.length > 0
  ) {
    upgradeUrl = options.upgradeUrl
  }

  return {
    key: decision.key,
    label,
    outcome: decision.outcome,
    reason: decision.reason,
    detail: decision.detail,
    limit: decision.limit,
    remaining: decision.remaining,
    requiresConnectivity,
    requiresAdministrator,
    upgradeUrl,
    available: decision.outcome === 'ALLOWED'
  }
}

export function isCapabilityDecisionAllowed(
  decision: EntitlementDecision | null | undefined
): boolean {
  return decision?.outcome === 'ALLOWED'
}

/**
 * Throw CapabilityDeniedError when the decision is not ALLOWED.
 * Core Free keys are always allowed (defence in depth).
 */
export function requireCapability(
  key: CapabilityKey,
  decision: EntitlementDecision | null | undefined,
  options?: { catalogue?: CapabilityCatalogue; upgradeUrl?: string | null }
): EntitlementDecision {
  if (isCoreFreeCapabilityKey(key)) {
    return (
      decision ?? {
        outcome: 'ALLOWED',
        reason: 'core_baseline',
        key,
        limit: null,
        remaining: null,
        detail: 'Compiled Core Free baseline'
      }
    )
  }
  if (decision && decision.outcome === 'ALLOWED') {
    return decision
  }
  const fallback: EntitlementDecision = decision ?? {
    outcome: 'UNKNOWN',
    reason: 'unknown_key',
    key,
    limit: null,
    remaining: null,
    detail: 'Capability decision unavailable'
  }
  throw new CapabilityDeniedError(explainCapabilityDecision(fallback, options))
}

export function toIpcCapabilityError(explanation: CapabilityExplanation): {
  message: string
  code: typeof CAPABILITY_DENIED_IPC_CODE
  capability: CapabilityExplanation
} {
  return {
    message: explanation.detail || `${explanation.label} is not available`,
    code: CAPABILITY_DENIED_IPC_CODE,
    capability: explanation
  }
}

/** Human copy for lock UI — never frames UNKNOWN/offline as a purchase requirement. */
export function formatCapabilityLockMessage(explanation: CapabilityExplanation): string {
  if (explanation.available) return ''
  if (explanation.requiresConnectivity) {
    return `${explanation.label} is temporarily unavailable. Check connectivity or refresh entitlements.`
  }
  if (explanation.requiresAdministrator) {
    return `${explanation.label} requires an administrator or different role/device entitlement.`
  }
  if (explanation.outcome === 'UNKNOWN' || explanation.reason === 'unknown_key') {
    return `${explanation.label} status is unknown. Try again after entitlements refresh.`
  }
  if (explanation.reason === 'quota_exhausted') {
    return `${explanation.label} quota is exhausted${
      explanation.remaining != null ? ` (${explanation.remaining} remaining)` : ''
    }.`
  }
  return `${explanation.label} is not included in the current entitlement.`
}
