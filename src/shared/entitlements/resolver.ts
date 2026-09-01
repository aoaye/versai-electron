import { EntitlementProviderError } from './types'
import type {
  EntitlementProvider,
  EntitlementProviderKind,
  EntitlementSubjectContext,
  FixtureEntitlementScenario,
  PublicEntitlementSnapshot
} from './types'
import {
  emptyEntitlementSubjectContext,
  entitlementContextKey,
  isFixtureEntitlementScenario
} from './types'
import { CoreEntitlementProvider, buildCoreFreeGrants } from './providers/coreProvider'
import { FixtureEntitlementProvider } from './providers/fixtureProvider'
import { HostedEntitlementProviderAdapter } from './providers/hostedAdapter'
import {
  assertPublicSnapshotSafe,
  buildResolvingCoreSnapshot,
  toPublicEntitlementSnapshot
} from './publicSnapshot'

export interface EntitlementResolverOptions {
  /** When false, fixture provider cannot be selected (production / packaged). */
  allowFixtureProviders: boolean
  clientVersion?: string
  now?: () => number
  hosted?: HostedEntitlementProviderAdapter
  /** Optional fixture instance (e.g. delayed fetches in tests). */
  fixture?: FixtureEntitlementProvider
}

type Listener = (snapshot: PublicEntitlementSnapshot) => void

/**
 * Pure entitlement resolver (VRS-185).
 * Owns provider switching, generation stamps, abort, and context isolation.
 */
export class EntitlementResolver {
  private readonly allowFixtureProviders: boolean
  private clientVersion: string
  private readonly now: () => number
  private readonly core = new CoreEntitlementProvider()
  private fixture: FixtureEntitlementProvider | null
  private hosted: HostedEntitlementProviderAdapter
  private provider: EntitlementProvider
  private context: EntitlementSubjectContext = emptyEntitlementSubjectContext()
  private resolveGeneration = 0
  private snapshot: PublicEntitlementSnapshot
  private inFlight: AbortController | null = null
  private readonly listeners = new Set<Listener>()
  private networkFetchCount = 0

  constructor(options: EntitlementResolverOptions) {
    this.allowFixtureProviders = options.allowFixtureProviders
    this.clientVersion = options.clientVersion ?? '0.0.0'
    this.now = options.now ?? (() => Date.now())
    this.fixture = options.allowFixtureProviders
      ? (options.fixture ?? new FixtureEntitlementProvider())
      : null
    this.hosted = options.hosted ?? new HostedEntitlementProviderAdapter({ baseUrl: null })
    this.provider = this.core
    this.snapshot = this.buildCoreReady(0, this.context)
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getSnapshot(): PublicEntitlementSnapshot {
    return this.snapshot
  }

  getContext(): EntitlementSubjectContext {
    return { ...this.context }
  }

  getProviderKind(): EntitlementProviderKind {
    return this.provider.kind
  }

  /** Test/diagnostics: Core never increments this; hosted transport does. */
  getNetworkFetchCount(): number {
    return this.networkFetchCount
  }

  setClientVersion(version: string): void {
    this.clientVersion = version
  }

  selectProvider(kind: EntitlementProviderKind): void {
    if (kind === 'fixture') {
      if (!this.allowFixtureProviders || !this.fixture) {
        throw new EntitlementProviderError(
          'fixture_forbidden',
          'Fixture entitlement provider is not available in this build'
        )
      }
      this.provider = this.fixture
      return
    }
    if (kind === 'hosted') {
      this.provider = this.hosted
      return
    }
    this.provider = this.core
  }

  setFixtureScenario(scenario: FixtureEntitlementScenario): void {
    if (!isFixtureEntitlementScenario(scenario)) {
      throw new EntitlementProviderError('invalid_context', 'Unknown fixture entitlement scenario')
    }
    if (!this.fixture) {
      throw new EntitlementProviderError(
        'fixture_forbidden',
        'Fixture entitlement provider is not available in this build'
      )
    }
    this.fixture.setScenario(scenario)
  }

  /**
   * Switch subject context. Synchronously clears premium to Core decisions for the new
   * context, then resolves asynchronously. Stale responses cannot overwrite newer gens.
   */
  async setContext(next: EntitlementSubjectContext): Promise<PublicEntitlementSnapshot> {
    const prevKey = entitlementContextKey(this.context)
    const nextKey = entitlementContextKey(next)
    this.context = { ...next }
    if (prevKey !== nextKey) {
      // Synchronous premium clear for the new context.
      this.publish(this.buildResolving(this.bumpGeneration(), this.context))
    }
    return this.refresh()
  }

  async refresh(): Promise<PublicEntitlementSnapshot> {
    const generation = this.bumpGeneration()
    this.cancelInFlight()
    const controller = new AbortController()
    this.inFlight = controller

    // Keep current product visible only when same context mid-refresh; otherwise resolving Core.
    if (this.snapshot.status !== 'resolving') {
      this.publish({
        ...this.snapshot,
        resolveGeneration: generation,
        status: 'resolving',
        errorCode: null,
        errorDetail: null
      })
    } else {
      this.publish({ ...this.snapshot, resolveGeneration: generation })
    }

    const provider = this.provider
    if (provider.kind === 'hosted') {
      this.networkFetchCount += 1
    }

    try {
      const envelope = await provider.fetch({
        context: this.context,
        clientVersion: this.clientVersion,
        resolveGeneration: generation,
        signal: controller.signal,
        nowMs: this.now()
      })

      if (generation !== this.resolveGeneration || controller.signal.aborted) {
        return this.snapshot
      }

      const publicSnap = toPublicEntitlementSnapshot({
        resolveGeneration: generation,
        envelope,
        clientVersion: this.clientVersion,
        nowMs: this.now(),
        status: 'ready'
      })
      assertPublicSnapshotSafe(publicSnap)
      this.publish(publicSnap)
      return this.snapshot
    } catch (err) {
      if (generation !== this.resolveGeneration) {
        return this.snapshot
      }
      if (
        controller.signal.aborted ||
        (err instanceof EntitlementProviderError && err.code === 'cancelled')
      ) {
        // Newer refresh owns the state.
        return this.snapshot
      }
      const code =
        err instanceof EntitlementProviderError ? err.code : ('provider_unavailable' as const)
      const detail = err instanceof Error ? err.message : 'Entitlement resolution failed'
      // Fail closed on premium: publish Core grants for the current context.
      const coreEnvelope = await this.core.fetch({
        context: this.context,
        clientVersion: this.clientVersion,
        resolveGeneration: generation,
        signal: new AbortController().signal,
        nowMs: this.now()
      })
      if (generation !== this.resolveGeneration) return this.snapshot
      const publicSnap = toPublicEntitlementSnapshot({
        resolveGeneration: generation,
        envelope: coreEnvelope,
        clientVersion: this.clientVersion,
        nowMs: this.now(),
        status: 'error',
        errorCode: code,
        errorDetail: detail
      })
      assertPublicSnapshotSafe(publicSnap)
      this.publish(publicSnap)
      return this.snapshot
    } finally {
      if (this.inFlight === controller) this.inFlight = null
    }
  }

  /** Discard a late response by advancing generation without awaiting a fetch. */
  invalidate(): void {
    this.cancelInFlight()
    this.publish(this.buildResolving(this.bumpGeneration(), this.context))
  }

  private bumpGeneration(): number {
    this.resolveGeneration += 1
    return this.resolveGeneration
  }

  private cancelInFlight(): void {
    if (this.inFlight) {
      this.inFlight.abort()
      this.inFlight = null
    }
  }

  private buildCoreReady(
    generation: number,
    context: EntitlementSubjectContext
  ): PublicEntitlementSnapshot {
    const snap = buildResolvingCoreSnapshot({
      resolveGeneration: generation,
      context,
      providerKind: 'core',
      clientVersion: this.clientVersion,
      nowMs: this.now(),
      grants: buildCoreFreeGrants()
    })
    return Object.freeze({ ...snap, status: 'ready' as const })
  }

  private buildResolving(
    generation: number,
    context: EntitlementSubjectContext
  ): PublicEntitlementSnapshot {
    return buildResolvingCoreSnapshot({
      resolveGeneration: generation,
      context,
      providerKind: this.provider.kind,
      clientVersion: this.clientVersion,
      nowMs: this.now(),
      grants: buildCoreFreeGrants()
    })
  }

  private publish(snapshot: PublicEntitlementSnapshot): void {
    this.snapshot = snapshot
    for (const listener of this.listeners) {
      listener(snapshot)
    }
  }
}
