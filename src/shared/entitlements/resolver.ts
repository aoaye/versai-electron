import { EntitlementProviderError } from './types'
import type {
  EntitlementProvider,
  EntitlementProviderKind,
  EntitlementSnapshotEnvelope,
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
import type { EntitlementCachePort } from './cacheTypes'
import {
  emptyEntitlementTrustStore,
  stripEntitlementSecrets,
  verifyEntitlementEnvelope,
  type EntitlementTrustStore,
  type EntitlementVerifyRejectReason
} from './signing'

export interface EntitlementResolverOptions {
  /** When false, fixture provider cannot be selected (production / packaged). */
  allowFixtureProviders: boolean
  clientVersion?: string
  now?: () => number
  /** Optional session monotonic clock (e.g. performance.now). */
  monotonic?: () => number
  hosted?: HostedEntitlementProviderAdapter
  /** Optional fixture instance (e.g. delayed fetches in tests). */
  fixture?: FixtureEntitlementProvider
  trustStore?: EntitlementTrustStore
  cache?: EntitlementCachePort
}

type Listener = (snapshot: PublicEntitlementSnapshot) => void

const TRANSIENT_PROVIDER_ERRORS = new Set(['timeout', 'network', 'provider_unavailable'])

function mapVerifyReasonToError(
  reason: EntitlementVerifyRejectReason
): EntitlementProviderError['code'] {
  switch (reason) {
    case 'clock_rollback':
      return 'clock_rollback'
    case 'offline_grace_exceeded':
      return 'offline_grace_exceeded'
    case 'revoked_device':
      return 'revoked_device'
    case 'context_mismatch':
      return 'invalid_context'
    case 'unsupported_version':
      return 'unsupported_version'
    case 'schema_mismatch':
      return 'schema_mismatch'
    default:
      return 'cache_invalid'
  }
}

/**
 * Entitlement resolver (VRS-185/186).
 * Owns provider switching, generation stamps, context isolation, and verified offline cache.
 */
export class EntitlementResolver {
  private readonly allowFixtureProviders: boolean
  private clientVersion: string
  private readonly now: () => number
  private readonly monotonic: () => number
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
  private trustStore: EntitlementTrustStore
  private readonly cache: EntitlementCachePort | null

  constructor(options: EntitlementResolverOptions) {
    this.allowFixtureProviders = options.allowFixtureProviders
    this.clientVersion = options.clientVersion ?? '0.0.0'
    this.now = options.now ?? (() => Date.now())
    this.monotonic = options.monotonic ?? (() => 0)
    this.fixture = options.allowFixtureProviders
      ? (options.fixture ?? new FixtureEntitlementProvider())
      : null
    this.hosted = options.hosted ?? new HostedEntitlementProviderAdapter({ baseUrl: null })
    this.provider = this.core
    this.trustStore = options.trustStore ?? emptyEntitlementTrustStore()
    this.cache = options.cache ?? null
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

  setTrustStore(store: EntitlementTrustStore): void {
    this.trustStore = store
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
      this.publish(this.buildResolving(this.bumpGeneration(), this.context))
    }
    return this.refresh()
  }

  async refresh(): Promise<PublicEntitlementSnapshot> {
    const generation = this.bumpGeneration()
    this.cancelInFlight()
    const controller = new AbortController()
    this.inFlight = controller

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

      return await this.publishFromEnvelope(generation, envelope, { fromCache: false })
    } catch (err) {
      if (generation !== this.resolveGeneration) {
        return this.snapshot
      }
      if (
        controller.signal.aborted ||
        (err instanceof EntitlementProviderError && err.code === 'cancelled')
      ) {
        return this.snapshot
      }
      const code =
        err instanceof EntitlementProviderError ? err.code : ('provider_unavailable' as const)
      const detail = err instanceof Error ? err.message : 'Entitlement resolution failed'

      if (TRANSIENT_PROVIDER_ERRORS.has(code)) {
        const cached = await this.tryPublishFromCache(generation)
        if (cached) return cached
      }

      return this.publishCoreError(generation, code, detail)
    } finally {
      if (this.inFlight === controller) this.inFlight = null
    }
  }

  /** Discard a late response by advancing generation without awaiting a fetch. */
  invalidate(): void {
    this.cancelInFlight()
    this.publish(this.buildResolving(this.bumpGeneration(), this.context))
  }

  private async publishFromEnvelope(
    generation: number,
    envelope: EntitlementSnapshotEnvelope,
    opts: { fromCache: boolean }
  ): Promise<PublicEntitlementSnapshot> {
    const nowMs = this.now()
    const sessionMonotonicMs = this.monotonic()

    if (envelope.providerKind === 'core') {
      const publicSnap = toPublicEntitlementSnapshot({
        resolveGeneration: generation,
        envelope: stripEntitlementSecrets(envelope),
        clientVersion: this.clientVersion,
        nowMs,
        status: 'ready'
      })
      assertPublicSnapshotSafe(publicSnap)
      this.publish(publicSnap)
      return this.snapshot
    }

    // Dev fixture live fetches may use placeholder signatures (not cached).
    // Cached / hosted premium always requires cryptographic verification.
    const requiresVerify = opts.fromCache || envelope.providerKind === 'hosted'

    if (!requiresVerify && envelope.providerKind === 'fixture' && this.allowFixtureProviders) {
      if (generation !== this.resolveGeneration) return this.snapshot
      const publicSnap = toPublicEntitlementSnapshot({
        resolveGeneration: generation,
        envelope: stripEntitlementSecrets(envelope),
        clientVersion: this.clientVersion,
        nowMs,
        status: 'ready'
      })
      assertPublicSnapshotSafe(publicSnap)
      this.publish(publicSnap)
      if (this.cache) {
        const clock = await this.cache.getClockEvidence(this.context)
        const verified = verifyEntitlementEnvelope({
          envelope,
          trustStore: this.trustStore,
          expectedContext: this.context,
          nowMs,
          lastVerifiedWallMs: clock?.lastVerifiedWallMs ?? null,
          sessionMonotonicMs,
          lastSessionMonotonicMs: null
        })
        if (verified.ok && generation === this.resolveGeneration) {
          await this.cache.save(this.context, envelope, { nowMs, sessionMonotonicMs })
        }
      }
      return this.snapshot
    }

    // Offline cache path already verified in tryPublishFromCache.
    if (opts.fromCache) {
      if (generation !== this.resolveGeneration) return this.snapshot
      if (this.cache) {
        await this.cache.setClockEvidence(this.context, {
          lastVerifiedWallMs: nowMs,
          lastSessionMonotonicMs: null
        })
      }
      if (generation !== this.resolveGeneration) return this.snapshot
      const publicSnap = toPublicEntitlementSnapshot({
        resolveGeneration: generation,
        envelope: stripEntitlementSecrets(envelope),
        clientVersion: this.clientVersion,
        nowMs,
        status: 'ready',
        errorCode: 'needs_online',
        errorDetail: 'Serving last verified entitlement snapshot while offline'
      })
      assertPublicSnapshotSafe(publicSnap)
      this.publish(publicSnap)
      return this.snapshot
    }

    const clock = this.cache ? await this.cache.getClockEvidence(this.context) : null
    const existing = this.cache ? await this.cache.load(this.context) : null
    if (generation !== this.resolveGeneration) return this.snapshot

    const wallFloor = Math.max(clock?.lastVerifiedWallMs ?? 0, existing?.lastVerifiedWallMs ?? 0)
    const verified = verifyEntitlementEnvelope({
      envelope,
      trustStore: this.trustStore,
      expectedContext: this.context,
      nowMs,
      lastVerifiedWallMs: wallFloor > 0 ? wallFloor : null,
      sessionMonotonicMs,
      lastSessionMonotonicMs: null
    })

    if (!verified.ok) {
      if (this.cache) await this.cache.clear(this.context)
      if (generation !== this.resolveGeneration) return this.snapshot
      return this.publishCoreError(
        generation,
        mapVerifyReasonToError(verified.reason),
        verified.detail
      )
    }

    if (this.cache) {
      await this.cache.save(this.context, envelope, {
        nowMs,
        sessionMonotonicMs
      })
    }
    if (generation !== this.resolveGeneration) return this.snapshot

    const publicSnap = toPublicEntitlementSnapshot({
      resolveGeneration: generation,
      envelope: stripEntitlementSecrets(envelope),
      clientVersion: this.clientVersion,
      nowMs,
      status: 'ready'
    })
    assertPublicSnapshotSafe(publicSnap)
    this.publish(publicSnap)
    return this.snapshot
  }

  private async tryPublishFromCache(generation: number): Promise<PublicEntitlementSnapshot | null> {
    if (!this.cache) return null
    const record = await this.cache.load(this.context)
    if (!record) return null
    if (record.contextKey !== entitlementContextKey(this.context)) {
      await this.cache.clear(this.context)
      return null
    }

    const nowMs = this.now()
    const sessionMonotonicMs = this.monotonic()
    const clock = await this.cache.getClockEvidence(this.context)
    const wallFloor = Math.max(record.lastVerifiedWallMs, clock?.lastVerifiedWallMs ?? 0)
    const verified = verifyEntitlementEnvelope({
      envelope: record.envelope,
      trustStore: this.trustStore,
      expectedContext: this.context,
      nowMs,
      lastVerifiedWallMs: wallFloor,
      sessionMonotonicMs,
      lastSessionMonotonicMs: null
    })

    if (generation !== this.resolveGeneration) return this.snapshot

    if (!verified.ok) {
      await this.cache.clear(this.context)
      await this.publishCoreError(
        generation,
        mapVerifyReasonToError(verified.reason),
        verified.detail
      )
      return this.snapshot
    }

    await this.publishFromEnvelope(generation, record.envelope, { fromCache: true })
    return this.snapshot
  }

  private async publishCoreError(
    generation: number,
    code: EntitlementProviderError['code'],
    detail: string
  ): Promise<PublicEntitlementSnapshot> {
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
