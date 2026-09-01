/**
 * Human-readable entitlement lifecycle / status labels (VRS-189).
 * Labels are display-only — never branch capability logic on these strings.
 */

import type {
  EntitlementLifecycleState,
  EntitlementProductDisplay,
  EntitlementProviderErrorCode,
  PublicEntitlementSnapshot,
  PublicEntitlementStatus
} from './types'

const LIFECYCLE_LABELS: Record<EntitlementLifecycleState, string> = {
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

export type EntitlementOperationalState = 'ready' | 'resolving' | 'error' | 'offline' | 'stale'

export function formatEntitlementLifecycleLabel(lifecycle: EntitlementLifecycleState): string {
  return LIFECYCLE_LABELS[lifecycle]
}

export function formatEntitlementStatusLabel(status: PublicEntitlementStatus): string {
  switch (status) {
    case 'ready':
      return 'Ready'
    case 'resolving':
      return 'Refreshing…'
    case 'error':
      return 'Error'
    default: {
      const _exhaustive: never = status
      return _exhaustive
    }
  }
}

/**
 * Operator-facing connection/freshness state distinct from product lifecycle.
 * Offline = serving verified cache while needing network; stale = refresh hint overdue.
 */
export function resolveEntitlementOperationalState(
  snapshot: {
    status: PublicEntitlementStatus
    errorCode: EntitlementProviderErrorCode | null
    refreshAtMs: number | null
  },
  nowMs: number
): EntitlementOperationalState {
  if (snapshot.status === 'resolving') return 'resolving'
  if (snapshot.status === 'error') return 'error'
  if (snapshot.errorCode === 'needs_online') return 'offline'
  if (
    snapshot.refreshAtMs != null &&
    Number.isFinite(snapshot.refreshAtMs) &&
    nowMs > snapshot.refreshAtMs
  ) {
    return 'stale'
  }
  return 'ready'
}

export function formatEntitlementOperationalLabel(state: EntitlementOperationalState): string {
  switch (state) {
    case 'ready':
      return 'Ready (online)'
    case 'resolving':
      return 'Refreshing…'
    case 'error':
      return 'Error'
    case 'offline':
      return 'Offline (cached)'
    case 'stale':
      return 'Stale (refresh overdue)'
    default: {
      const _exhaustive: never = state
      return _exhaustive
    }
  }
}

/** Absolute local timestamp — no relative “now/ago” (safe for pure React render). */
export function formatTimestampAbsolute(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '—'
  try {
    return new Date(ms).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short'
    })
  } catch {
    return '—'
  }
}

export function formatTimestampMs(ms: number | null | undefined, nowMs: number): string {
  if (ms == null || !Number.isFinite(ms)) return '—'
  try {
    const d = new Date(ms)
    const absolute = d.toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short'
    })
    const deltaMs = ms - nowMs
    if (Math.abs(deltaMs) < 60_000) return `${absolute} (now)`
    if (deltaMs > 0) {
      const mins = Math.round(deltaMs / 60_000)
      if (mins < 120) return `${absolute} (in ${mins} min)`
      const hours = Math.round(mins / 60)
      if (hours < 48) return `${absolute} (in ${hours} h)`
      return `${absolute} (in ${Math.round(hours / 24)} d)`
    }
    const agoMins = Math.round(-deltaMs / 60_000)
    if (agoMins < 120) return `${absolute} (${agoMins} min ago)`
    const agoHours = Math.round(agoMins / 60)
    if (agoHours < 48) return `${absolute} (${agoHours} h ago)`
    return `${absolute} (${Math.round(agoHours / 24)} d ago)`
  } catch {
    return '—'
  }
}

/** Compact preflight / status detail from a public snapshot. */
export function summarizeEntitlementSnapshot(
  snapshot: Pick<
    PublicEntitlementSnapshot,
    | 'product'
    | 'status'
    | 'errorCode'
    | 'errorDetail'
    | 'issuedAtMs'
    | 'refreshAtMs'
    | 'offlineValidUntilMs'
    | 'context'
  >,
  nowMs: number
): string {
  const product = snapshot.product
  const lifecycle = formatEntitlementLifecycleLabel(product.lifecycle)
  const operational = formatEntitlementOperationalLabel(
    resolveEntitlementOperationalState(snapshot, nowMs)
  )
  const parts = [`${product.displayName} — ${lifecycle}`, `Status: ${operational}`]
  if (snapshot.errorDetail) {
    parts.push(`Detail: ${snapshot.errorDetail}`)
  }
  parts.push(
    `Last refresh: ${formatTimestampMs(snapshot.refreshAtMs ?? snapshot.issuedAtMs, nowMs)}`
  )
  parts.push(`Offline valid until: ${formatTimestampMs(snapshot.offlineValidUntilMs, nowMs)}`)
  const ctxBits = [
    snapshot.context.accountId ? `account ${snapshot.context.accountId}` : null,
    snapshot.context.organizationId ? `org ${snapshot.context.organizationId}` : null,
    snapshot.context.locationId ? `location ${snapshot.context.locationId}` : null,
    snapshot.context.deviceId ? `device ${snapshot.context.deviceId}` : null
  ].filter(Boolean)
  if (ctxBits.length > 0) {
    parts.push(`Context: ${ctxBits.join(', ')}`)
  } else {
    parts.push('Context: local / unsigned-in')
  }
  if (product.billingManagedBy === 'organization') {
    parts.push('Billing is managed by your organization administrator.')
  }
  return parts.join('. ')
}

export function canSelfManageBilling(product: EntitlementProductDisplay): boolean {
  return product.billingManagedBy !== 'organization' && Boolean(product.manageUrl)
}
