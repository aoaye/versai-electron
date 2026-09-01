import type {
  CachedEntitlementRecord,
  EntitlementCachePort,
  EntitlementClockEvidence
} from './cacheTypes'
import { createCachedEntitlementRecord } from './cacheTypes'
import { stripEntitlementSecrets } from './signing'
import type { EntitlementSnapshotEnvelope, EntitlementSubjectContext } from './types'
import { entitlementContextKey } from './types'

/** In-memory cache port for unit tests. */
export class MemoryEntitlementCache implements EntitlementCachePort {
  private readonly records = new Map<string, CachedEntitlementRecord>()
  private readonly clocks = new Map<string, EntitlementClockEvidence>()

  async save(
    context: EntitlementSubjectContext,
    envelope: EntitlementSnapshotEnvelope,
    meta: { nowMs: number; sessionMonotonicMs: number | null }
  ): Promise<void> {
    const key = entitlementContextKey(context)
    const record = createCachedEntitlementRecord({
      context,
      envelope: stripEntitlementSecrets(envelope),
      nowMs: meta.nowMs,
      sessionMonotonicMs: meta.sessionMonotonicMs
    })
    this.records.set(key, record)
    this.clocks.set(key, {
      contextKey: key,
      lastVerifiedWallMs: meta.nowMs,
      lastSessionMonotonicMs: null
    })
  }

  async load(context: EntitlementSubjectContext): Promise<CachedEntitlementRecord | null> {
    return this.records.get(entitlementContextKey(context)) ?? null
  }

  async clear(context: EntitlementSubjectContext): Promise<void> {
    const key = entitlementContextKey(context)
    this.records.delete(key)
    this.clocks.delete(key)
  }

  async getClockEvidence(
    context: EntitlementSubjectContext
  ): Promise<EntitlementClockEvidence | null> {
    return this.clocks.get(entitlementContextKey(context)) ?? null
  }

  async setClockEvidence(
    context: EntitlementSubjectContext,
    evidence: Omit<EntitlementClockEvidence, 'contextKey'>
  ): Promise<void> {
    const key = entitlementContextKey(context)
    this.clocks.set(key, { contextKey: key, ...evidence })
  }

  /** Test helper: mutate stored JSON-equivalent record in place. */
  mutate(
    context: EntitlementSubjectContext,
    mutator: (record: CachedEntitlementRecord) => void
  ): void {
    const key = entitlementContextKey(context)
    const record = this.records.get(key)
    if (!record) return
    mutator(record)
  }
}
