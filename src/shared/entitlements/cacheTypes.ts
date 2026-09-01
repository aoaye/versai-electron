import type { EntitlementSnapshotEnvelope, EntitlementSubjectContext } from './types'
import { entitlementContextKey } from './types'

export const ENTITLEMENT_CACHE_FORMAT_VERSION = 1 as const

export interface CachedEntitlementRecord {
  formatVersion: typeof ENTITLEMENT_CACHE_FORMAT_VERSION
  contextKey: string
  envelope: EntitlementSnapshotEnvelope
  cachedAtMs: number
  lastVerifiedWallMs: number
  lastSessionMonotonicMs: number | null
}

export interface EntitlementClockEvidence {
  contextKey: string
  lastVerifiedWallMs: number
  lastSessionMonotonicMs: number | null
}

export interface EntitlementCachePort {
  save(
    context: EntitlementSubjectContext,
    envelope: EntitlementSnapshotEnvelope,
    meta: { nowMs: number; sessionMonotonicMs: number | null }
  ): Promise<void>
  load(context: EntitlementSubjectContext): Promise<CachedEntitlementRecord | null>
  clear(context: EntitlementSubjectContext): Promise<void>
  getClockEvidence(context: EntitlementSubjectContext): Promise<EntitlementClockEvidence | null>
  setClockEvidence(
    context: EntitlementSubjectContext,
    evidence: Omit<EntitlementClockEvidence, 'contextKey'>
  ): Promise<void>
}

export function createCachedEntitlementRecord(input: {
  context: EntitlementSubjectContext
  envelope: EntitlementSnapshotEnvelope
  nowMs: number
  sessionMonotonicMs: number | null
}): CachedEntitlementRecord {
  return {
    formatVersion: ENTITLEMENT_CACHE_FORMAT_VERSION,
    contextKey: entitlementContextKey(input.context),
    envelope: input.envelope,
    cachedAtMs: input.nowMs,
    lastVerifiedWallMs: input.nowMs,
    lastSessionMonotonicMs: input.sessionMonotonicMs
  }
}
