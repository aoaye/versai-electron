/**
 * Shared fixtures for managed content unit tests (VRS-238).
 * Trust keys are test fixtures only — not production trust roots.
 */

import {
  MANAGED_CONTENT_FORMAT_VERSION,
  type SignedPackageManifest
} from '../../../src/shared/managedContent'
import { generateEd25519KeyPair } from '../../../src/shared/crypto/ed25519'
import { sha256Hex, signPackageManifest } from '../../../src/shared/managedContent/trust'

export function artifactFromBytes(
  bytes: Buffer | string,
  mediaType?: string
): { sha256: string; byteSize: number; mediaType?: string; bytes: Buffer } {
  const buf = typeof bytes === 'string' ? Buffer.from(bytes, 'utf8') : bytes
  return {
    sha256: sha256Hex(buf),
    byteSize: buf.byteLength,
    ...(mediaType ? { mediaType } : {}),
    bytes: buf
  }
}

export function baseManifest(over?: Partial<SignedPackageManifest>): Omit<
  SignedPackageManifest,
  'signature'
> & {
  signature?: SignedPackageManifest['signature']
} {
  const art = artifactFromBytes('hello-managed-content', 'application/octet-stream')
  return {
    formatVersion: MANAGED_CONTENT_FORMAT_VERSION,
    packageId: 'pkg.songbook.demo',
    releaseId: 'rel-1',
    channel: 'songbook',
    version: '1.0.0',
    artifacts: [{ sha256: art.sha256, byteSize: art.byteSize, mediaType: art.mediaType }],
    compatibility: {
      appVersionMin: '1.0.0',
      appVersionMax: null,
      schemaVersion: 1,
      os: ['linux', 'darwin', 'win32'],
      arch: ['x64', 'arm64'],
      packageType: 'songbook_bundle',
      dependencies: [],
      minFreeDiskBytes: 1024
    },
    signature: {
      algorithm: 'ed25519',
      keyId: 'test-key',
      signature: null
    },
    releaseNotes: 'Initial release',
    rollbackEligible: true,
    ...over
  }
}

export function signedFixture(over?: Partial<SignedPackageManifest>): {
  manifest: SignedPackageManifest
  trustKey: ReturnType<typeof generateEd25519KeyPair>['trustKey']
  privateKeyPem: string
  artifactBytes: Buffer
} {
  const key = generateEd25519KeyPair('test-key')
  const art = artifactFromBytes('hello-managed-content', 'application/octet-stream')
  const unsigned = baseManifest({
    artifacts: [{ sha256: art.sha256, byteSize: art.byteSize, mediaType: art.mediaType }],
    ...over
  })
  const manifest = signPackageManifest(unsigned, {
    keyId: key.trustKey.keyId,
    privateKeyPem: key.privateKeyPem
  })
  return {
    manifest,
    trustKey: key.trustKey,
    privateKeyPem: key.privateKeyPem,
    artifactBytes: art.bytes
  }
}
