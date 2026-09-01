import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { NDI_INTEGRATION_CAPABILITY } from '../../src/shared/ndi/types'
import { FileEntitlementCacheStore } from '../../src/main/entitlements/entitlementCacheStore'
import {
  ENTITLEMENT_ENVELOPE_FORMAT_VERSION,
  HostedEntitlementProviderAdapter,
  emptyEntitlementSubjectContext,
  type EntitlementSnapshotEnvelope,
  type EntitlementSubjectContext,
  type HostedEntitlementTransport
} from '../../src/shared/entitlements'
import { EntitlementResolver } from '../../src/shared/entitlements/resolver'
import { MemoryEntitlementCache } from '../../src/shared/entitlements/memoryCache'
import {
  MAX_OFFLINE_GRACE_MS,
  computeOfflineDeadlineMs,
  detectClockRollback,
  generateEntitlementSigningKeyPair,
  signEntitlementEnvelope,
  stripEntitlementSecrets,
  verifyEntitlementEnvelope
} from '../../src/shared/entitlements/signing'
import { FIXTURE_PRODUCT_MAPPINGS } from '../../src/shared/capabilities'

function baseEnvelope(
  context: EntitlementSubjectContext,
  over?: Partial<EntitlementSnapshotEnvelope>
): Omit<EntitlementSnapshotEnvelope, 'signature'> {
  const baseGrants =
    FIXTURE_PRODUCT_MAPPINGS.find((p) => p.productId === 'product:production-pro-fixture')
      ?.grants ?? []
  const grants = [
    ...baseGrants,
    ...baseGrants
      .filter((g) => g.scope === 'user')
      .map((g) => ({ ...g, scope: 'organization' as const }))
  ]
  return {
    formatVersion: ENTITLEMENT_ENVELOPE_FORMAT_VERSION,
    providerKind: 'hosted',
    issuer: 'versai:test-issuer',
    subject: { ...context },
    catalogueRevision: 'test@1',
    grants,
    issuedAtMs: 1_000_000,
    refreshAtMs: 1_000_000 + 60_000,
    expiresAtMs: null,
    offlineValidUntilMs: 1_000_000 + MAX_OFFLINE_GRACE_MS,
    product: {
      productId: 'product:production-pro-fixture',
      displayName: 'Production Pro',
      lifecycle: 'active'
    },
    accessToken: 'secret-token-do-not-persist',
    ...over
  }
}

describe('entitlement signing', () => {
  it('verifies a correctly signed matching-context envelope', () => {
    const { trustKey, privateKeyPem } = generateEntitlementSigningKeyPair('key-1')
    const context = emptyEntitlementSubjectContext()
    const signed = signEntitlementEnvelope(baseEnvelope(context), {
      keyId: 'key-1',
      privateKeyPem
    })
    const result = verifyEntitlementEnvelope({
      envelope: signed,
      trustStore: { keys: [trustKey] },
      expectedContext: context,
      nowMs: 1_000_000 + 1000
    })
    expect(result.ok).toBe(true)
  })

  it('rejects tampered payload, wrong context, unknown keys, and revoked devices', () => {
    const { trustKey, privateKeyPem } = generateEntitlementSigningKeyPair('key-1')
    const context = { ...emptyEntitlementSubjectContext(), accountId: 'a1' }
    const signed = signEntitlementEnvelope(baseEnvelope(context), {
      keyId: 'key-1',
      privateKeyPem
    })

    const tampered = {
      ...signed,
      grants: signed.grants.map((g) =>
        g.key === NDI_INTEGRATION_CAPABILITY ? { ...g, value: false } : g
      )
    }
    expect(
      verifyEntitlementEnvelope({
        envelope: tampered,
        trustStore: { keys: [trustKey] },
        expectedContext: context,
        nowMs: 1_000_100
      }).ok
    ).toBe(false)

    expect(
      verifyEntitlementEnvelope({
        envelope: signed,
        trustStore: { keys: [trustKey] },
        expectedContext: { ...context, organizationId: 'other' },
        nowMs: 1_000_100
      })
    ).toMatchObject({ ok: false, reason: 'context_mismatch' })

    expect(
      verifyEntitlementEnvelope({
        envelope: signed,
        trustStore: { keys: [] },
        expectedContext: context,
        nowMs: 1_000_100
      })
    ).toMatchObject({ ok: false, reason: 'unknown_key' })

    const revoked = signEntitlementEnvelope(
      baseEnvelope(context, {
        product: {
          productId: 'product:production-pro-fixture',
          displayName: 'Revoked',
          lifecycle: 'revoked_device'
        }
      }),
      { keyId: 'key-1', privateKeyPem }
    )
    expect(
      verifyEntitlementEnvelope({
        envelope: revoked,
        trustStore: { keys: [trustKey] },
        expectedContext: context,
        nowMs: 1_000_100
      })
    ).toMatchObject({ ok: false, reason: 'revoked_device' })
  })

  it('caps offline grace at 60 days and detects clock rollback', () => {
    const context = emptyEntitlementSubjectContext()
    const issuedAtMs = 0
    const envelope = {
      ...baseEnvelope(context, {
        issuedAtMs,
        offlineValidUntilMs: issuedAtMs + MAX_OFFLINE_GRACE_MS * 2
      }),
      signature: { algorithm: 'ed25519', keyId: 'k', signature: 'x' }
    } as EntitlementSnapshotEnvelope
    expect(computeOfflineDeadlineMs(envelope)).toBe(issuedAtMs + MAX_OFFLINE_GRACE_MS)

    // Small NTP-style jumps are not material rollback.
    expect(
      detectClockRollback({
        nowMs: 1_000,
        lastVerifiedWallMs: 1_000 + 10 * 60 * 1000
      })
    ).toBe(false)

    // DST fall-back (~1h) is within tolerance.
    expect(
      detectClockRollback({
        nowMs: 1_000,
        lastVerifiedWallMs: 1_000 + 60 * 60 * 1000
      })
    ).toBe(false)

    // Multi-hour backward jump is material rollback.
    expect(
      detectClockRollback({
        nowMs: 1_000,
        lastVerifiedWallMs: 1_000 + 3 * 60 * 60 * 1000
      })
    ).toBe(true)
  })

  it('supports overlapping rotated trust keys', () => {
    const older = generateEntitlementSigningKeyPair('old')
    const newer = generateEntitlementSigningKeyPair('new')
    older.trustKey = { ...older.trustKey, notBeforeMs: 0, notAfterMs: 5_000 }
    newer.trustKey = { ...newer.trustKey, notBeforeMs: 4_000, notAfterMs: null }
    const context = emptyEntitlementSubjectContext()
    const signedOld = signEntitlementEnvelope(baseEnvelope(context, { issuedAtMs: 4_500 }), {
      keyId: 'old',
      privateKeyPem: older.privateKeyPem
    })
    const signedNew = signEntitlementEnvelope(baseEnvelope(context, { issuedAtMs: 4_500 }), {
      keyId: 'new',
      privateKeyPem: newer.privateKeyPem
    })
    const store = { keys: [older.trustKey, newer.trustKey] }
    expect(
      verifyEntitlementEnvelope({
        envelope: signedOld,
        trustStore: store,
        expectedContext: context,
        nowMs: 4_500
      }).ok
    ).toBe(true)
    expect(
      verifyEntitlementEnvelope({
        envelope: signedNew,
        trustStore: store,
        expectedContext: context,
        nowMs: 4_500
      }).ok
    ).toBe(true)
    expect(
      verifyEntitlementEnvelope({
        envelope: signedOld,
        trustStore: store,
        expectedContext: context,
        nowMs: 6_000
      })
    ).toMatchObject({ ok: false, reason: 'key_expired' })
  })
})

describe('entitlement offline cache', () => {
  it('retains verified premium across transient refresh failure within grace', async () => {
    const { trustKey, privateKeyPem } = generateEntitlementSigningKeyPair('key-1')
    const context = { ...emptyEntitlementSubjectContext(), accountId: 'acct-1' }
    let wall = 1_000_000
    let calls = 0
    const transport: HostedEntitlementTransport = {
      fetch: async () => {
        calls += 1
        if (calls === 1) {
          const signed = signEntitlementEnvelope(baseEnvelope(context, { issuedAtMs: wall }), {
            keyId: 'key-1',
            privateKeyPem
          })
          return { status: 200, body: signed }
        }
        return { status: 503, body: { error: 'down' } }
      }
    }
    const cache = new MemoryEntitlementCache()
    const resolver = new EntitlementResolver({
      allowFixtureProviders: false,
      clientVersion: '1.0.0',
      now: () => wall,
      monotonic: () => wall,
      trustStore: { keys: [trustKey] },
      cache,
      hosted: new HostedEntitlementProviderAdapter({
        baseUrl: 'https://example.test',
        transport,
        maxRetries: 0
      })
    })
    resolver.selectProvider('hosted')
    await resolver.setContext(context)
    expect(resolver.getSnapshot().decisions[NDI_INTEGRATION_CAPABILITY]?.outcome).toBe('ALLOWED')
    const stored = await cache.load(context)
    expect(stored?.envelope.accessToken).toBeNull()
    expect(JSON.stringify(stored)).not.toMatch(/secret-token/)

    wall += 60_000
    await resolver.refresh()
    expect(resolver.getSnapshot().status).toBe('ready')
    expect(resolver.getSnapshot().errorCode).toBe('needs_online')
    expect(resolver.getSnapshot().decisions[NDI_INTEGRATION_CAPABILITY]?.outcome).toBe('ALLOWED')
  })

  it('blocks premium after offline grace and on clock rollback', async () => {
    const { trustKey, privateKeyPem } = generateEntitlementSigningKeyPair('key-1')
    const context = { ...emptyEntitlementSubjectContext(), accountId: 'acct-grace' }
    let wall = 1_000_000
    const signed = signEntitlementEnvelope(
      baseEnvelope(context, {
        issuedAtMs: wall,
        offlineValidUntilMs: wall + MAX_OFFLINE_GRACE_MS
      }),
      { keyId: 'key-1', privateKeyPem }
    )
    const cache = new MemoryEntitlementCache()
    await cache.save(context, signed, { nowMs: wall, sessionMonotonicMs: 0 })

    const failTransport: HostedEntitlementTransport = {
      fetch: async () => ({ status: 503, body: {} })
    }
    const resolver = new EntitlementResolver({
      allowFixtureProviders: false,
      now: () => wall,
      monotonic: () => 1,
      trustStore: { keys: [trustKey] },
      cache,
      hosted: new HostedEntitlementProviderAdapter({
        baseUrl: 'https://example.test',
        transport: failTransport,
        maxRetries: 0
      })
    })
    resolver.selectProvider('hosted')
    await resolver.setContext(context)
    expect(resolver.getSnapshot().decisions[NDI_INTEGRATION_CAPABILITY]?.outcome).toBe('ALLOWED')

    wall = 1_000_000 + MAX_OFFLINE_GRACE_MS + 1
    await resolver.refresh()
    expect(resolver.getSnapshot().decisions[NDI_INTEGRATION_CAPABILITY]?.outcome).toBe('DENIED')
    expect(resolver.getSnapshot().errorCode).toBe('offline_grace_exceeded')

    // Restore within grace then roll clock back beyond DST tolerance.
    wall = 1_000_000 + 1000
    await cache.save(context, signed, { nowMs: wall, sessionMonotonicMs: 10 })
    wall = 1_000_000 + 1000 - 3 * 60 * 60 * 1000
    await resolver.refresh()
    expect(resolver.getSnapshot().errorCode).toBe('clock_rollback')
    expect(resolver.getSnapshot().decisions[NDI_INTEGRATION_CAPABILITY]?.outcome).toBe('DENIED')
    // Core still present.
    expect(resolver.getSnapshot().decisions['core.live.blackout']?.outcome).toBe('ALLOWED')

    // Online recovery after rollback restores premium when clock is honest again.
    wall = 1_000_000 + 2000
    let recovered = false
    const recoverTransport: HostedEntitlementTransport = {
      fetch: async () => {
        recovered = true
        return {
          status: 200,
          body: signEntitlementEnvelope(baseEnvelope(context, { issuedAtMs: wall }), {
            keyId: 'key-1',
            privateKeyPem
          })
        }
      }
    }
    const recoveredResolver = new EntitlementResolver({
      allowFixtureProviders: false,
      now: () => wall,
      monotonic: () => 2,
      trustStore: { keys: [trustKey] },
      cache,
      hosted: new HostedEntitlementProviderAdapter({
        baseUrl: 'https://example.test',
        transport: recoverTransport,
        maxRetries: 0
      })
    })
    recoveredResolver.selectProvider('hosted')
    await recoveredResolver.setContext(context)
    expect(recovered).toBe(true)
    expect(recoveredResolver.getSnapshot().decisions[NDI_INTEGRATION_CAPABILITY]?.outcome).toBe(
      'ALLOWED'
    )
  })

  it('clears corrupt cache files without extending premium', async () => {
    const context = { ...emptyEntitlementSubjectContext(), accountId: 'acct-corrupt' }
    const root = await mkdtemp(path.join(tmpdir(), 'versai-ent-corrupt-'))
    const store = new FileEntitlementCacheStore(root)
    const { createHash } = await import('node:crypto')
    const slug = createHash('sha256')
      .update(
        `${context.accountId ?? ''}\u001f${context.organizationId ?? ''}\u001f${context.locationId ?? ''}\u001f${context.deviceId ?? ''}`
      )
      .digest('hex')
      .slice(0, 32)
    const cachePath = path.join(root, 'cache', `${slug}.json`)
    const { mkdir } = await import('node:fs/promises')
    await mkdir(path.dirname(cachePath), { recursive: true })
    await writeFile(cachePath, '{not-json', 'utf8')
    expect(await store.load(context)).toBeNull()
  })

  it('isolates cache entries across contexts and rejects FS tampering', async () => {
    const { trustKey, privateKeyPem } = generateEntitlementSigningKeyPair('key-1')
    const ctxA = { ...emptyEntitlementSubjectContext(), organizationId: 'org-a' }
    const ctxB = { ...emptyEntitlementSubjectContext(), organizationId: 'org-b' }
    const root = await mkdtemp(path.join(tmpdir(), 'versai-ent-cache-'))
    const store = new FileEntitlementCacheStore(root)
    const signedA = signEntitlementEnvelope(baseEnvelope(ctxA), {
      keyId: 'key-1',
      privateKeyPem
    })
    await store.save(ctxA, signedA, { nowMs: 1_000, sessionMonotonicMs: 1 })
    expect(await store.load(ctxB)).toBeNull()

    const loaded = await store.load(ctxA)
    expect(loaded).not.toBeNull()
    expect(stripEntitlementSecrets(loaded!.envelope).accessToken).toBeNull()

    // Tamper with on-disk payload.
    const files = await readFile(
      path.join(
        root,
        'cache',
        (await import('node:crypto'))
          .createHash('sha256')
          .update(
            `${ctxA.accountId ?? ''}\u001f${ctxA.organizationId ?? ''}\u001f${ctxA.locationId ?? ''}\u001f${ctxA.deviceId ?? ''}`
          )
          .digest('hex')
          .slice(0, 32) + '.json'
      ),
      'utf8'
    )
    const parsed = JSON.parse(files) as { envelope: EntitlementSnapshotEnvelope }
    parsed.envelope.subject.organizationId = 'org-evil'
    await writeFile(
      path.join(
        root,
        'cache',
        (await import('node:crypto'))
          .createHash('sha256')
          .update(
            `${ctxA.accountId ?? ''}\u001f${ctxA.organizationId ?? ''}\u001f${ctxA.locationId ?? ''}\u001f${ctxA.deviceId ?? ''}`
          )
          .digest('hex')
          .slice(0, 32) + '.json'
      ),
      JSON.stringify(parsed)
    )

    const resolver = new EntitlementResolver({
      allowFixtureProviders: false,
      now: () => 1_500,
      trustStore: { keys: [trustKey] },
      cache: store,
      hosted: new HostedEntitlementProviderAdapter({
        baseUrl: 'https://example.test',
        transport: { fetch: async () => ({ status: 503, body: {} }) },
        maxRetries: 0
      })
    })
    resolver.selectProvider('hosted')
    await resolver.setContext(ctxA)
    expect(resolver.getSnapshot().decisions[NDI_INTEGRATION_CAPABILITY]?.outcome).toBe('DENIED')
  })

  it('rejects unsupported future schema versions without extending access', () => {
    const { trustKey, privateKeyPem } = generateEntitlementSigningKeyPair('key-1')
    const context = emptyEntitlementSubjectContext()
    const signed = signEntitlementEnvelope(baseEnvelope(context, { formatVersion: 99 }), {
      keyId: 'key-1',
      privateKeyPem
    })
    expect(
      verifyEntitlementEnvelope({
        envelope: signed,
        trustStore: { keys: [trustKey] },
        expectedContext: context,
        nowMs: 1_000_100
      })
    ).toMatchObject({ ok: false, reason: 'unsupported_version' })
  })
})
