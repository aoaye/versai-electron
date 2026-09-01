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

function createResolver(): EntitlementResolver {
  const allowFixtureProviders = !app.isPackaged
  const cache = new FileEntitlementCacheStore(entitlementsRootDir())
  const instance = new EntitlementResolver({
    allowFixtureProviders,
    clientVersion: app.getVersion?.() ?? '0.0.0',
    trustStore,
    cache,
    monotonic: () => Number(process.hrtime.bigint() / 1_000_000n)
  })
  // Fresh install: resolve Core locally (no network).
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
