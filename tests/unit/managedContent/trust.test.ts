import { emptyEd25519TrustStore, generateEd25519KeyPair } from '../../../src/shared/crypto/ed25519'
import {
  evaluatePackageTrust,
  sha256Hex,
  signPackageManifest
} from '../../../src/shared/managedContent/trust'
import { artifactFromBytes, baseManifest, signedFixture } from './fixtures'

describe('managedContent trust (VRS-238)', () => {
  it('reports trusted_signed for a valid signature and matching checksums', () => {
    const { manifest, trustKey, artifactBytes } = signedFixture()
    const result = evaluatePackageTrust({
      manifest,
      trustStore: { keys: [trustKey] },
      nowMs: 1_000,
      artifactBytesBySha256: { [manifest.artifacts[0]!.sha256]: artifactBytes }
    })
    expect(result.trustLevel).toBe('trusted_signed')
    expect(result.keyId).toBe('test-key')
  })

  it('reports unsigned honestly and never treats it as production-trusted', () => {
    const manifest = {
      ...baseManifest(),
      signature: { algorithm: 'ed25519', keyId: 'test-key', signature: null }
    }
    const result = evaluatePackageTrust({
      manifest,
      trustStore: emptyEd25519TrustStore(),
      nowMs: 1_000
    })
    expect(result.trustLevel).toBe('unsigned')
    expect(result.detail).toMatch(/never treated as production-trusted/i)
  })

  it('reports signed_unknown_key when the key is not in the trust store', () => {
    const { manifest } = signedFixture()
    const result = evaluatePackageTrust({
      manifest,
      trustStore: emptyEd25519TrustStore(),
      nowMs: 1_000
    })
    expect(result.trustLevel).toBe('signed_unknown_key')
  })

  it('reports tampered on payload mutation or checksum mismatch', () => {
    const { manifest, trustKey } = signedFixture()
    const tampered = {
      ...manifest,
      version: '9.9.9'
    }
    expect(
      evaluatePackageTrust({
        manifest: tampered,
        trustStore: { keys: [trustKey] },
        nowMs: 1_000
      }).trustLevel
    ).toBe('tampered')

    const wrongBytes = Buffer.from('not-the-artifact')
    expect(
      evaluatePackageTrust({
        manifest,
        trustStore: { keys: [trustKey] },
        nowMs: 1_000,
        artifactBytesBySha256: { [manifest.artifacts[0]!.sha256]: wrongBytes }
      }).trustLevel
    ).toBe('tampered')

    // Size fixture: declared size must match bytes.
    const art = artifactFromBytes('size-check')
    const key = generateEd25519KeyPair('size-key')
    const sized = signPackageManifest(
      baseManifest({
        artifacts: [{ sha256: art.sha256, byteSize: art.byteSize + 10 }],
        signature: { algorithm: 'ed25519', keyId: 'size-key', signature: null }
      }),
      { keyId: 'size-key', privateKeyPem: key.privateKeyPem }
    )
    expect(
      evaluatePackageTrust({
        manifest: sized,
        trustStore: { keys: [key.trustKey] },
        nowMs: 1_000,
        artifactBytesBySha256: { [art.sha256]: art.bytes }
      }).trustLevel
    ).toBe('tampered')
    expect(sha256Hex(art.bytes)).toBe(art.sha256)
  })

  it('reports revoked and withdrawn trust levels', () => {
    const { manifest, trustKey } = signedFixture()
    expect(
      evaluatePackageTrust({
        manifest,
        trustStore: { keys: [trustKey] },
        nowMs: 1_000,
        revocations: [
          {
            releaseId: manifest.releaseId,
            packageId: manifest.packageId,
            revokedAtMs: 500,
            reason: 'malware'
          }
        ]
      }).trustLevel
    ).toBe('revoked')

    expect(
      evaluatePackageTrust({
        manifest,
        trustStore: { keys: [trustKey] },
        nowMs: 1_000,
        withdrawals: [
          {
            releaseId: manifest.releaseId,
            packageId: manifest.packageId,
            withdrawnAtMs: 500,
            reason: 'licence expired'
          }
        ]
      }).trustLevel
    ).toBe('withdrawn')
  })
})
