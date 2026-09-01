/**
 * Capability catalogue & entitlement decision contract (VRS-184).
 * No plan names, prices, or SKUs — behaviour keys only.
 */

export const CAPABILITY_CATALOGUE_FORMAT_VERSION = 1 as const

/** Stable namespaced capability key (e.g. `integration.ndi`). */
export type CapabilityKey = string

export type CapabilityValueKind = 'boolean' | 'quantity' | 'consumable'

export type CapabilityScope = 'user' | 'device' | 'location' | 'organization' | 'service_run'

/** How the client should behave when the capability is unavailable. */
export type CapabilityUnavailableBehaviour = 'deny' | 'degrade' | 'hide'

export interface CapabilityDefinition {
  key: CapabilityKey
  valueKind: CapabilityValueKind
  /** Scopes at which this capability may be granted. */
  scopes: readonly CapabilityScope[]
  /** Compiled Core Free — cannot be removed by a downloaded catalogue. */
  coreFree: boolean
  /** Inclusive semver lower bound when set. */
  clientVersionMin: string | null
  /** Inclusive semver upper bound when set. */
  clientVersionMax: string | null
  unavailableBehaviour: CapabilityUnavailableBehaviour
  description: string
}

export interface CapabilityCatalogue {
  formatVersion: number
  /** Optional label for diagnostics; never a plan/SKU name used in branching. */
  label: string
  capabilities: readonly CapabilityDefinition[]
}

/**
 * A grant from an entitlement snapshot (VRS-185/186 supply these).
 * Value meaning depends on valueKind of the capability definition.
 */
export interface EntitlementGrant {
  key: CapabilityKey
  scope: CapabilityScope
  /** Subject id within the scope (user id, device id, org id, run id). */
  subjectId: string | null
  /** Boolean true, quantity limit, or remaining consumable units. */
  value: boolean | number
  /** Epoch ms; null = no expiry in this snapshot. */
  expiresAt: number | null
}

export interface EntitlementContext {
  /** Scope being evaluated. */
  scope: CapabilityScope
  subjectId: string | null
  /** App semver string for client-version bounds. */
  clientVersion: string
  /** Wall clock for expiry checks (injectable for tests). */
  nowMs: number
  /** When true, offline-lease rules may apply (VRS-186); evaluator records reason only. */
  offline?: boolean
}

export type EntitlementOutcome = 'ALLOWED' | 'DENIED' | 'UNKNOWN'

export type EntitlementReasonCode =
  | 'allowed'
  | 'core_baseline'
  | 'not_entitled'
  | 'role'
  | 'device_limit'
  | 'quota_exhausted'
  | 'region'
  | 'offline_lease'
  | 'unsupported_client'
  | 'temporary_unavailable'
  | 'unknown_key'
  | 'scope_mismatch'
  | 'expired'
  | 'core_invariant'

export interface EntitlementDecision {
  outcome: EntitlementOutcome
  reason: EntitlementReasonCode
  key: CapabilityKey
  /** Effective numeric limit when applicable. */
  limit: number | null
  /** Remaining consumable units when applicable. */
  remaining: number | null
  detail: string
}

/**
 * Product → capability mapping contract (no prices).
 * Packaging may change server-side without an app release.
 */
export interface ProductCapabilityMapping {
  /** Opaque product id — never branched on in application UI. */
  productId: string
  grants: readonly EntitlementGrant[]
}
