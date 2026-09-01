/**
 * Entitlement provider contracts (VRS-185).
 * Envelopes may carry secrets; renderer only receives PublicEntitlementSnapshot.
 */

import type { EntitlementDecision, EntitlementGrant } from '../capabilities/types'

export const ENTITLEMENT_ENVELOPE_FORMAT_VERSION = 1 as const

export type EntitlementProviderKind = 'core' | 'fixture' | 'hosted'

/** Commercial / access lifecycle reflected in product display metadata (not plan-name branching). */
export type EntitlementLifecycleState =
  | 'core'
  | 'trial'
  | 'active'
  | 'payment_issue'
  | 'grace'
  | 'expired'
  | 'revoked_device'
  | 'role_restricted'
  | 'quota_limited'

export interface EntitlementSubjectContext {
  accountId: string | null
  organizationId: string | null
  locationId: string | null
  deviceId: string | null
}

export function emptyEntitlementSubjectContext(): EntitlementSubjectContext {
  return {
    accountId: null,
    organizationId: null,
    locationId: null,
    deviceId: null
  }
}

export function entitlementContextKey(ctx: EntitlementSubjectContext): string {
  return [
    ctx.accountId ?? '',
    ctx.organizationId ?? '',
    ctx.locationId ?? '',
    ctx.deviceId ?? ''
  ].join('\u001f')
}

export interface EntitlementProductDisplay {
  /** Opaque product id — never use for capability branching. */
  productId: string
  displayName: string
  lifecycle: EntitlementLifecycleState
  /** Optional provider description — never invent packaging in app logic. */
  description?: string | null
  /** Provider manage/upgrade HTTPS URL — validated before openExternal (VRS-189). */
  manageUrl?: string | null
  /** Who can change billing; organization → admin guidance, not checkout. */
  billingManagedBy?: 'self' | 'organization' | null
}

/** Signature fields for VRS-186; never sent to the renderer. */
export interface EntitlementSignatureMetadata {
  algorithm: string | null
  keyId: string | null
  signature: string | null
}

export interface EntitlementSnapshotEnvelope {
  formatVersion: number
  providerKind: EntitlementProviderKind
  issuer: string
  subject: EntitlementSubjectContext
  catalogueRevision: string
  grants: readonly EntitlementGrant[]
  issuedAtMs: number
  refreshAtMs: number | null
  expiresAtMs: number | null
  offlineValidUntilMs: number | null
  product: EntitlementProductDisplay
  signature: EntitlementSignatureMetadata
  /** Hosted bearer — never sent to the renderer. */
  accessToken?: string | null
}

export type EntitlementProviderErrorCode =
  | 'cancelled'
  | 'timeout'
  | 'network'
  | 'unsupported_version'
  | 'schema_mismatch'
  | 'fixture_forbidden'
  | 'provider_unavailable'
  | 'invalid_context'
  | 'cache_invalid'
  | 'clock_rollback'
  | 'needs_online'
  | 'offline_grace_exceeded'
  | 'revoked_device'

export class EntitlementProviderError extends Error {
  readonly code: EntitlementProviderErrorCode

  constructor(code: EntitlementProviderErrorCode, message: string) {
    super(message)
    this.name = 'EntitlementProviderError'
    this.code = code
  }
}

export interface EntitlementProviderRequest {
  context: EntitlementSubjectContext
  clientVersion: string
  resolveGeneration: number
  signal: AbortSignal
  nowMs: number
}

export interface EntitlementProvider {
  readonly kind: EntitlementProviderKind
  fetch(request: EntitlementProviderRequest): Promise<EntitlementSnapshotEnvelope>
}

export type PublicEntitlementStatus = 'ready' | 'resolving' | 'error'

/**
 * Renderer-safe snapshot: decisions + display metadata only.
 * No accessToken, signature payload, or provider secrets.
 */
export interface PublicEntitlementSnapshot {
  resolveGeneration: number
  providerKind: EntitlementProviderKind
  context: EntitlementSubjectContext
  catalogueRevision: string
  product: EntitlementProductDisplay
  status: PublicEntitlementStatus
  errorCode: EntitlementProviderErrorCode | null
  errorDetail: string | null
  issuedAtMs: number | null
  /** Last successful refresh / envelope refresh hint (VRS-189). */
  refreshAtMs: number | null
  expiresAtMs: number | null
  offlineValidUntilMs: number | null
  decisions: Readonly<Record<string, EntitlementDecision>>
  /**
   * Privacy-minimal metered usage. Empty until hosted metering ships.
   * Never grants allowance beyond decisions.
   */
  usageObservations: readonly import('./usageObservations').UsageObservation[]
}

export type FixtureEntitlementScenario =
  | 'core'
  | 'production_pro'
  | 'trial'
  | 'payment_issue'
  | 'grace'
  | 'expired'
  | 'revoked_device'
  | 'role_restricted'
  | 'quota_limited'

export const FIXTURE_ENTITLEMENT_SCENARIOS: readonly FixtureEntitlementScenario[] = [
  'core',
  'production_pro',
  'trial',
  'payment_issue',
  'grace',
  'expired',
  'revoked_device',
  'role_restricted',
  'quota_limited'
] as const

export function isFixtureEntitlementScenario(value: unknown): value is FixtureEntitlementScenario {
  return (
    typeof value === 'string' &&
    (FIXTURE_ENTITLEMENT_SCENARIOS as readonly string[]).includes(value)
  )
}
