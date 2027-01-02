import { app } from 'electron'
import path from 'node:path'
import type {
  EntitlementProviderKind,
  EntitlementSubjectContext,
  FixtureEntitlementScenario,
  PublicEntitlementSnapshot
} from '../../shared/entitlements'
import { EntitlementResolver } from '../../shared/entitlements/resolver'
import {
  emptyEntitlementTrustStore,
  type EntitlementTrustStore
} from '../../shared/entitlements/signing'
import { FileEntitlementCacheStore } from './entitlementCacheStore'

let resolver: EntitlementResolver | null = null
let trustStore: EntitlementTrustStore = emptyEntitlementTrustStore()

function entitlementsRootDir(): string {
  const userData = typeof app.getPath === 'function' ? app.getPath('userData') : null
  if (!userData) {
    throw new Error('Entitlement cache requires app.getPath("userData")')
  }
  return path.join(userData, 'entitlements')
}

/**
 * Pre-commercial local access unlock (refinement 24):
 * While paid plans are not yet launched, grant local integration capabilities
 * (MIDI, Lighting, Timecode, Multi-route Stage, Multichannel Audio, NDI)
 * without requiring an account or subscription, while preserving the full
 * entitlement architecture and keeping unit tests isolated.
 * Set `VERSAI_ENFORCE_COMMERCIAL_GATES=1` to enforce Core Free limits.
 */
export function shouldUnlockPreCommercialCapabilities(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  if (env['VERSAI_ENFORCE_COMMERCIAL_GATES'] === '1') return false
  if (env['NODE_ENV'] === 'test' || env['JEST_WORKER_ID']) return false
  return true
}

function createResolver(): EntitlementResolver {
  const preCommercialUnlock = shouldUnlockPreCommercialCapabilities()
  const allowFixtureProviders = !app.isPackaged || preCommercialUnlock
  const cache = new FileEntitlementCacheStore(entitlementsRootDir())
  const instance = new EntitlementResolver({
    allowFixtureProviders,
    clientVersion: app.getVersion?.() ?? '0.0.0',
    trustStore,
    cache,
    monotonic: () => Number(process.hrtime.bigint() / 1_000_000n)
  })
  if (preCommercialUnlock) {
    instance.selectProvider('fixture')
    instance.setFixtureScenario('production_pro')
  }
  // Fresh install: resolve locally (no network).
  void instance.refresh()
  return instance
}

export function getEntitlementResolver(): EntitlementResolver {
  if (!resolver) resolver = createResolver()
  return resolver
}

export function resetEntitlementResolverForTests(): void {
  resolver = null
}

/** Inject public trust keys (no private material). Used by tests / future key distribution. */
export function setEntitlementTrustStore(store: EntitlementTrustStore): void {
  trustStore = store
  if (resolver) resolver.setTrustStore(store)
}

export function getEntitlementSnapshot(): PublicEntitlementSnapshot {
  return getEntitlementResolver().getSnapshot()
}

export async function refreshEntitlements(): Promise<PublicEntitlementSnapshot> {
  return getEntitlementResolver().refresh()
}

export async function setEntitlementContext(
  context: EntitlementSubjectContext
): Promise<PublicEntitlementSnapshot> {
  return getEntitlementResolver().setContext(context)
}

export function selectEntitlementProvider(kind: EntitlementProviderKind): void {
  getEntitlementResolver().selectProvider(kind)
}

export function areEntitlementFixturesAllowed(): boolean {
  return !app.isPackaged
}

export function setEntitlementFixtureScenario(scenario: FixtureEntitlementScenario): void {
  getEntitlementResolver().setFixtureScenario(scenario)
}

export function subscribeEntitlementSnapshot(
  listener: (snapshot: PublicEntitlementSnapshot) => void
): () => void {
  return getEntitlementResolver().subscribe(listener)
}
