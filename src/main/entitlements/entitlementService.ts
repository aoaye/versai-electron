import { app } from 'electron'
import {
  EntitlementResolver,
  type EntitlementProviderKind,
  type EntitlementSubjectContext,
  type FixtureEntitlementScenario,
  type PublicEntitlementSnapshot
} from '../../shared/entitlements'

let resolver: EntitlementResolver | null = null

function createResolver(): EntitlementResolver {
  const allowFixtureProviders = !app.isPackaged
  const instance = new EntitlementResolver({
    allowFixtureProviders,
    clientVersion: app.getVersion?.() ?? '0.0.0'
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

export function setEntitlementFixtureScenario(scenario: FixtureEntitlementScenario): void {
  getEntitlementResolver().setFixtureScenario(scenario)
}

export function subscribeEntitlementSnapshot(
  listener: (snapshot: PublicEntitlementSnapshot) => void
): () => void {
  return getEntitlementResolver().subscribe(listener)
}
