import { isCoreFreeCapabilityKey } from './coreBaseline'
import type {
  CapabilityCatalogue,
  CapabilityDefinition,
  CapabilityKey,
  EntitlementContext,
  EntitlementDecision,
  EntitlementGrant
} from './types'

function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((x) => parseInt(x, 10) || 0)
  const pb = b.split('.').map((x) => parseInt(x, 10) || 0)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d < 0 ? -1 : 1
  }
  return 0
}

function findDefinition(
  catalogue: CapabilityCatalogue,
  key: CapabilityKey
): CapabilityDefinition | undefined {
  return catalogue.capabilities.find((c) => c.key === key)
}

function decision(
  partial: Omit<EntitlementDecision, 'limit' | 'remaining'> & {
    limit?: number | null
    remaining?: number | null
  }
): EntitlementDecision {
  return {
    limit: partial.limit ?? null,
    remaining: partial.remaining ?? null,
    ...partial
  }
}

/**
 * Pure entitlement evaluator (VRS-184).
 * Deterministic; no I/O. Providers/caching → VRS-185/186; UI gates → VRS-187.
 */
export function evaluateCapability(input: {
  catalogue: CapabilityCatalogue
  grants: readonly EntitlementGrant[]
  key: CapabilityKey
  context: EntitlementContext
  /** Units to consume for consumable checks (default 1). */
  requestedUnits?: number
}): EntitlementDecision {
  const { catalogue, grants, key, context } = input
  const requestedUnits = input.requestedUnits ?? 1
  const def = findDefinition(catalogue, key)

  // Core Free compiled baseline — always allowed when key is in the invariant set.
  if (isCoreFreeCapabilityKey(key)) {
    return decision({
      outcome: 'ALLOWED',
      reason: 'core_baseline',
      key,
      detail: 'Compiled Core Free baseline'
    })
  }

  if (!def) {
    // Unknown premium keys fail closed for creation/administration.
    return decision({
      outcome: 'UNKNOWN',
      reason: 'unknown_key',
      key,
      detail: 'Capability not present in catalogue; fail closed for premium actions'
    })
  }

  if (def.coreFree) {
    return decision({
      outcome: 'ALLOWED',
      reason: 'core_baseline',
      key,
      detail: 'Catalogue marks capability Core Free'
    })
  }

  if (!Array.isArray(def.scopes) || !def.scopes.includes(context.scope)) {
    return decision({
      outcome: 'DENIED',
      reason: 'scope_mismatch',
      key,
      detail: `Capability not grantable at scope ${context.scope}`
    })
  }

  if (def.clientVersionMin && compareSemver(context.clientVersion, def.clientVersionMin) < 0) {
    return decision({
      outcome: 'DENIED',
      reason: 'unsupported_client',
      key,
      detail: `Requires client >= ${def.clientVersionMin}`
    })
  }
  if (def.clientVersionMax && compareSemver(context.clientVersion, def.clientVersionMax) > 0) {
    return decision({
      outcome: 'DENIED',
      reason: 'unsupported_client',
      key,
      detail: `Requires client <= ${def.clientVersionMax}`
    })
  }

  const matching = grants.filter(
    (g) =>
      g.key === key &&
      g.scope === context.scope &&
      (g.subjectId === null || g.subjectId === context.subjectId)
  )

  if (matching.length === 0) {
    return decision({
      outcome: 'DENIED',
      reason: 'not_entitled',
      key,
      detail: 'No matching entitlement grant'
    })
  }

  // Prefer non-expired grants; expired → DENIED expired if all expired.
  const live = matching.filter((g) => g.expiresAt === null || g.expiresAt > context.nowMs)
  if (live.length === 0) {
    return decision({
      outcome: 'DENIED',
      reason: 'expired',
      key,
      detail: 'All matching grants expired'
    })
  }

  if (def.valueKind === 'boolean') {
    const allowed = live.some((g) => g.value === true)
    return allowed
      ? decision({
          outcome: 'ALLOWED',
          reason: 'allowed',
          key,
          detail: 'Boolean grant present'
        })
      : decision({
          outcome: 'DENIED',
          reason: 'not_entitled',
          key,
          detail: 'Boolean grant is false'
        })
  }

  // Quantity / consumable: highest numeric value wins (deterministic limit precedence).
  let best = -Infinity
  for (const g of live) {
    if (typeof g.value === 'number' && Number.isFinite(g.value)) {
      best = Math.max(best, g.value)
    }
  }
  if (!Number.isFinite(best) || best < 0) {
    return decision({
      outcome: 'DENIED',
      reason: 'not_entitled',
      key,
      detail: 'No numeric grant'
    })
  }

  if (def.valueKind === 'quantity') {
    return decision({
      outcome: 'ALLOWED',
      reason: 'allowed',
      key,
      limit: best,
      detail: `Quantity limit ${best}`
    })
  }

  // consumable
  if (best < requestedUnits) {
    return decision({
      outcome: 'DENIED',
      reason: 'quota_exhausted',
      key,
      limit: best,
      remaining: best,
      detail: `Need ${requestedUnits}, remaining ${best}`
    })
  }
  return decision({
    outcome: 'ALLOWED',
    reason: 'allowed',
    key,
    limit: best,
    remaining: best,
    detail: `Consumable remaining ${best}`
  })
}

/** Convenience: true only when outcome is ALLOWED. */
export function isCapabilityAllowed(input: Parameters<typeof evaluateCapability>[0]): boolean {
  return evaluateCapability(input).outcome === 'ALLOWED'
}
