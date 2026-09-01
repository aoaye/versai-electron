import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type {
  CachedEntitlementRecord,
  EntitlementCachePort,
  EntitlementClockEvidence
} from '../../shared/entitlements/cacheTypes'
import {
  ENTITLEMENT_CACHE_FORMAT_VERSION,
  createCachedEntitlementRecord
} from '../../shared/entitlements/cacheTypes'
import { stripEntitlementSecrets } from '../../shared/entitlements/signing'
import type {
  EntitlementSnapshotEnvelope,
  EntitlementSubjectContext
} from '../../shared/entitlements/types'
import { entitlementContextKey } from '../../shared/entitlements/types'

function contextFileSlug(contextKey: string): string {
  return createHash('sha256').update(contextKey).digest('hex').slice(0, 32)
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await readFile(filePath)
    return true
  } catch {
    return false
  }
}

async function atomicWriteJson(filePath: string, value: unknown): Promise<void> {
  const dir = path.dirname(filePath)
  await mkdir(dir, { recursive: true })
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`
  try {
    await writeFile(tempPath, JSON.stringify(value), 'utf8')
    // Validate readable JSON before commit.
    JSON.parse(await readFile(tempPath, 'utf8'))
    if (await pathExists(filePath)) {
      await unlink(filePath)
    }
    await rename(tempPath, filePath)
  } catch (err) {
    try {
      await unlink(tempPath)
    } catch {
      // ignore cleanup
    }
    throw err
  }
}

function isCachedRecord(value: unknown): value is CachedEntitlementRecord {
  if (!value || typeof value !== 'object') return false
  const o = value as Partial<CachedEntitlementRecord>
  return (
    o.formatVersion === ENTITLEMENT_CACHE_FORMAT_VERSION &&
    typeof o.contextKey === 'string' &&
    !!o.envelope &&
    typeof o.cachedAtMs === 'number' &&
    typeof o.lastVerifiedWallMs === 'number'
  )
}

function isClockEvidence(value: unknown): value is EntitlementClockEvidence {
  if (!value || typeof value !== 'object') return false
  const o = value as Partial<EntitlementClockEvidence>
  return typeof o.contextKey === 'string' && typeof o.lastVerifiedWallMs === 'number'
}

/**
 * Context-partitioned entitlement cache under userData (VRS-186).
 * Never persists accessToken; signatures are public verification material only.
 */
export class FileEntitlementCacheStore implements EntitlementCachePort {
  constructor(private readonly rootDir: string) {}

  private recordPath(contextKey: string): string {
    return path.join(this.rootDir, 'cache', `${contextFileSlug(contextKey)}.json`)
  }

  private clockPath(contextKey: string): string {
    return path.join(this.rootDir, 'clock', `${contextFileSlug(contextKey)}.json`)
  }

  async save(
    context: EntitlementSubjectContext,
    envelope: EntitlementSnapshotEnvelope,
    meta: { nowMs: number; sessionMonotonicMs: number | null }
  ): Promise<void> {
    const key = entitlementContextKey(context)
    const stripped = stripEntitlementSecrets(envelope)
    if (stripped.accessToken) {
      throw new Error('Refusing to persist entitlement accessToken')
    }
    const record = createCachedEntitlementRecord({
      context,
      envelope: stripped,
      nowMs: meta.nowMs,
      sessionMonotonicMs: meta.sessionMonotonicMs
    })
    await atomicWriteJson(this.recordPath(key), record)
    await this.setClockEvidence(context, {
      lastVerifiedWallMs: meta.nowMs,
      lastSessionMonotonicMs: null
    })
  }

  async load(context: EntitlementSubjectContext): Promise<CachedEntitlementRecord | null> {
    const key = entitlementContextKey(context)
    const filePath = this.recordPath(key)
    try {
      const raw = await readFile(filePath, 'utf8')
      const parsed: unknown = JSON.parse(raw)
      if (!isCachedRecord(parsed)) {
        await this.clear(context)
        return null
      }
      if (parsed.contextKey !== key) {
        await this.clear(context)
        return null
      }
      if (parsed.envelope?.accessToken) {
        // Tamper / old bug — destroy.
        await this.clear(context)
        return null
      }
      return parsed
    } catch {
      return null
    }
  }

  async clear(context: EntitlementSubjectContext): Promise<void> {
    const key = entitlementContextKey(context)
    for (const filePath of [this.recordPath(key), this.clockPath(key)]) {
      try {
        await unlink(filePath)
      } catch {
        // ignore
      }
    }
  }

  async getClockEvidence(
    context: EntitlementSubjectContext
  ): Promise<EntitlementClockEvidence | null> {
    const key = entitlementContextKey(context)
    try {
      const raw = await readFile(this.clockPath(key), 'utf8')
      const parsed: unknown = JSON.parse(raw)
      if (!isClockEvidence(parsed) || parsed.contextKey !== key) return null
      return parsed
    } catch {
      return null
    }
  }

  async setClockEvidence(
    context: EntitlementSubjectContext,
    evidence: Omit<EntitlementClockEvidence, 'contextKey'>
  ): Promise<void> {
    const key = entitlementContextKey(context)
    await atomicWriteJson(this.clockPath(key), {
      contextKey: key,
      lastVerifiedWallMs: evidence.lastVerifiedWallMs,
      lastSessionMonotonicMs: evidence.lastSessionMonotonicMs
    } satisfies EntitlementClockEvidence)
  }
}
