import { NDI_INTEGRATION_CAPABILITY } from '../../src/shared/ndi/types'
import {
  CoreEntitlementProvider,
  ENTITLEMENT_ENVELOPE_FORMAT_VERSION,
  EntitlementProviderError,
  FixtureEntitlementProvider,
  HostedEntitlementProviderAdapter,
  assertPublicSnapshotSafe,
  emptyEntitlementSubjectContext,
  toPublicEntitlementSnapshot,
  type EntitlementSnapshotEnvelope,
  type HostedEntitlementTransport
} from '../../src/shared/entitlements'
import { EntitlementResolver } from '../../src/shared/entitlements/resolver'

describe('CoreEntitlementProvider', () => {
  it('resolves Core baseline with no network side effects', async () => {
    const provider = new CoreEntitlementProvider()
    const envelope = await provider.fetch({
      context: emptyEntitlementSubjectContext(),
      clientVersion: '1.0.0',
      resolveGeneration: 1,
      signal: new AbortController().signal,
      nowMs: 1_000
    })
    expect(envelope.providerKind).toBe('core')
    expect(envelope.product.lifecycle).toBe('core')
    expect(envelope.grants.some((g) => g.key === 'core.live.blackout')).toBe(true)
    expect(envelope.accessToken).toBeNull()
  })
})

describe('FixtureEntitlementProvider', () => {
  it('represents trial/active/payment/grace/expired/revoked/role/quota states', async () => {
    const scenarios = [
      'trial',
      'production_pro',
      'payment_issue',
      'grace',
      'expired',
      'revoked_device',
      'role_restricted',
      'quota_limited'
    ] as const
    for (const scenario of scenarios) {
      const provider = new FixtureEntitlementProvider(scenario)
      const envelope = await provider.fetch({
        context: emptyEntitlementSubjectContext(),
        clientVersion: '1.0.0',
        resolveGeneration: 1,
        signal: new AbortController().signal,
        nowMs: 1_000
      })
      expect(envelope.product.lifecycle).toBe(scenario === 'production_pro' ? 'active' : scenario)
      expect(envelope.accessToken).toBeTruthy()
      expect(envelope.signature.signature).toBeTruthy()
    }
  })
})

describe('toPublicEntitlementSnapshot', () => {
  it('strips tokens and signatures from renderer snapshots', async () => {
    const provider = new FixtureEntitlementProvider('production_pro')
    const envelope = await provider.fetch({
      context: emptyEntitlementSubjectContext(),
      clientVersion: '1.0.0',
      resolveGeneration: 1,
      signal: new AbortController().signal,
      nowMs: 1_000
    })
    const publicSnap = toPublicEntitlementSnapshot({
      resolveGeneration: 1,
      envelope,
      clientVersion: '1.0.0',
      nowMs: 1_000
    })
    assertPublicSnapshotSafe(publicSnap)
    expect(JSON.stringify(publicSnap)).not.toMatch(/fixture-secret-token|accessToken/)
    expect(publicSnap.decisions[NDI_INTEGRATION_CAPABILITY]?.outcome).toBe('ALLOWED')
  })
})

describe('EntitlementResolver', () => {
  it('starts as Core and never increments hosted network count', async () => {
    const resolver = new EntitlementResolver({
      allowFixtureProviders: true,
      clientVersion: '1.0.0',
      now: () => 5_000
    })
    await resolver.refresh()
    expect(resolver.getProviderKind()).toBe('core')
    expect(resolver.getSnapshot().product.lifecycle).toBe('core')
    expect(resolver.getSnapshot().decisions['core.live.clear']?.outcome).toBe('ALLOWED')
    expect(resolver.getNetworkFetchCount()).toBe(0)
  })

  it('forbids fixture provider when disallowed (production)', () => {
    const resolver = new EntitlementResolver({
      allowFixtureProviders: false,
      clientVersion: '1.0.0'
    })
    expect(() => resolver.selectProvider('fixture')).toThrow(EntitlementProviderError)
    try {
      resolver.selectProvider('fixture')
    } catch (err) {
      expect(err).toBeInstanceOf(EntitlementProviderError)
      expect((err as EntitlementProviderError).code).toBe('fixture_forbidden')
    }
  })

  it('clears previous context grants synchronously on context switch', async () => {
    const resolver = new EntitlementResolver({
      allowFixtureProviders: true,
      clientVersion: '1.0.0',
      now: () => 10_000,
      fixture: new FixtureEntitlementProvider('production_pro', { delayMs: 40 })
    })
    resolver.selectProvider('fixture')
    await resolver.setContext({
      accountId: 'acct-a',
      organizationId: 'org-a',
      locationId: 'loc-a',
      deviceId: 'dev-a'
    })
    expect(resolver.getSnapshot().decisions[NDI_INTEGRATION_CAPABILITY]?.outcome).toBe('ALLOWED')
    expect(resolver.getSnapshot().context.organizationId).toBe('org-a')

    const snapshots: string[] = []
    resolver.subscribe((s) => {
      snapshots.push(
        `${s.status}:${s.context.organizationId}:${s.decisions[NDI_INTEGRATION_CAPABILITY]?.outcome}`
      )
    })

    const pending = resolver.setContext({
      accountId: 'acct-b',
      organizationId: 'org-b',
      locationId: 'loc-b',
      deviceId: 'dev-b'
    })
    // Synchronous premium clear should already show Core (DENIED NDI) for org-b.
    expect(resolver.getSnapshot().context.organizationId).toBe('org-b')
    expect(resolver.getSnapshot().decisions[NDI_INTEGRATION_CAPABILITY]?.outcome).toBe('DENIED')
    await pending
    expect(resolver.getSnapshot().context.organizationId).toBe('org-b')
    expect(snapshots.some((s) => s.includes('org-b:DENIED'))).toBe(true)
  })

  it('ignores stale/out-of-order provider responses', async () => {
    let resolveFirst!: (value: { status: number; body: unknown }) => void
    let call = 0
    const staleBody: EntitlementSnapshotEnvelope = {
      formatVersion: ENTITLEMENT_ENVELOPE_FORMAT_VERSION,
      providerKind: 'hosted',
      issuer: 'test',
      subject: emptyEntitlementSubjectContext(),
      catalogueRevision: 'stale',
      grants: [
        {
          key: NDI_INTEGRATION_CAPABILITY,
          scope: 'user',
          subjectId: null,
          value: true,
          expiresAt: null
        }
      ],
      issuedAtMs: 1,
      refreshAtMs: null,
      expiresAtMs: null,
      offlineValidUntilMs: null,
      product: {
        productId: 'product:stale',
        displayName: 'Stale',
        lifecycle: 'active'
      },
      signature: { algorithm: 'x', keyId: 'k', signature: 'sig' },
      accessToken: 'secret'
    }
    const transport: HostedEntitlementTransport = {
      fetch: async (_path, init) => {
        call += 1
        if (call === 1) {
          return await new Promise((resolve, reject) => {
            resolveFirst = resolve
            init.signal.addEventListener(
              'abort',
              () => reject(new EntitlementProviderError('cancelled', 'aborted')),
              { once: true }
            )
          })
        }
        throw new EntitlementProviderError('network', 'unexpected second hosted call')
      }
    }
    const hosted = new HostedEntitlementProviderAdapter({
      baseUrl: 'https://example.test',
      transport,
      timeoutMs: 30_000,
      maxRetries: 0
    })
    const resolver = new EntitlementResolver({
      allowFixtureProviders: false,
      clientVersion: '1.0.0',
      now: () => 1,
      hosted
    })
    resolver.selectProvider('hosted')
    const first = resolver.refresh()
    resolver.selectProvider('core')
    await resolver.refresh()
    resolveFirst({ status: 200, body: staleBody })
    await first.catch(() => undefined)
    expect(resolver.getSnapshot().catalogueRevision).not.toBe('stale')
    expect(resolver.getSnapshot().providerKind).toBe('core')
    expect(resolver.getSnapshot().decisions[NDI_INTEGRATION_CAPABILITY]?.outcome).toBe('DENIED')
  })
})

describe('HostedEntitlementProviderAdapter', () => {
  it('reports provider_unavailable without a configured issuer', async () => {
    const hosted = new HostedEntitlementProviderAdapter({ baseUrl: null })
    await expect(
      hosted.fetch({
        context: emptyEntitlementSubjectContext(),
        clientVersion: '1.0.0',
        resolveGeneration: 1,
        signal: new AbortController().signal,
        nowMs: 1
      })
    ).rejects.toMatchObject({ code: 'provider_unavailable' })
  })

  it('times out and supports cancellation', async () => {
    const transport: HostedEntitlementTransport = {
      fetch: async (_path, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(new Error('aborted')))
        })
    }
    const hosted = new HostedEntitlementProviderAdapter({
      baseUrl: 'https://example.test',
      transport,
      timeoutMs: 20,
      maxRetries: 0,
      sleep: async () => undefined
    })
    await expect(
      hosted.fetch({
        context: emptyEntitlementSubjectContext(),
        clientVersion: '1.0.0',
        resolveGeneration: 1,
        signal: new AbortController().signal,
        nowMs: 1
      })
    ).rejects.toMatchObject({ code: 'timeout' })

    const controller = new AbortController()
    const pending = hosted.fetch({
      context: emptyEntitlementSubjectContext(),
      clientVersion: '1.0.0',
      resolveGeneration: 2,
      signal: controller.signal,
      nowMs: 1
    })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ code: 'cancelled' })
  })

  it('does not retry non-transient provider_unavailable responses', async () => {
    let calls = 0
    const transport: HostedEntitlementTransport = {
      fetch: async () => {
        calls += 1
        return { status: 401, body: { error: 'unauthorized' } }
      }
    }
    const hosted = new HostedEntitlementProviderAdapter({
      baseUrl: 'https://example.test',
      transport,
      maxRetries: 3,
      sleep: async () => undefined
    })
    await expect(
      hosted.fetch({
        context: emptyEntitlementSubjectContext(),
        clientVersion: '1.0.0',
        resolveGeneration: 1,
        signal: new AbortController().signal,
        nowMs: 1
      })
    ).rejects.toMatchObject({ code: 'provider_unavailable' })
    expect(calls).toBe(1)
  })

  it('rejects unsupported envelope versions', async () => {
    const transport: HostedEntitlementTransport = {
      fetch: async () => ({
        status: 200,
        body: {
          formatVersion: 99,
          providerKind: 'hosted',
          issuer: 'x',
          subject: emptyEntitlementSubjectContext(),
          catalogueRevision: 'x',
          grants: [],
          issuedAtMs: 1,
          refreshAtMs: null,
          expiresAtMs: null,
          offlineValidUntilMs: null,
          product: { productId: 'p', displayName: 'P', lifecycle: 'active' },
          signature: { algorithm: null, keyId: null, signature: null }
        }
      })
    }
    const hosted = new HostedEntitlementProviderAdapter({
      baseUrl: 'https://example.test',
      transport,
      maxRetries: 0
    })
    await expect(
      hosted.fetch({
        context: emptyEntitlementSubjectContext(),
        clientVersion: '1.0.0',
        resolveGeneration: 1,
        signal: new AbortController().signal,
        nowMs: 1
      })
    ).rejects.toMatchObject({ code: 'unsupported_version' })
  })
})
