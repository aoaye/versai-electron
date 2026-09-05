/**
 * Package trust evaluation (VRS-238).
 * Node-only — uses `node:crypto` via shared Ed25519 helpers.
 * Deep-import from main/tests: `shared/managedContent/trust` — do not re-export from the
 * managedContent barrel (Vite must not pull node:crypto into the renderer).
 *
 * Production trust roots are not claimed here; callers inject a trust store (tests use fixtures).
 */

import { createHash } from 'node:crypto'
import { canonicalizeJson } from '../crypto/canonicalizeJson'
import {
  ED25519_ALGORITHM,
  findEd25519TrustKey,
  signEd25519Payload,
  type Ed25519TrustStore,
  verifyEd25519Signature
} from '../crypto/ed25519'
import type {
  ImmutableArtifact,
  PackageTrustLevel,
  RevocationRecord,
  SignedPackageManifest,
  WithdrawalRecord
} from './types'

/** Payload covered by the package signature — excludes signature bytes. */
export function buildPackageManifestSigningPayload(manifest: SignedPackageManifest): string {
  const { signature, ...rest } = manifest
  return canonicalizeJson({
    ...rest,
    signature: {
      algorithm: signature.algorithm,
      keyId: signature.keyId
    }
  })
}

export function sha256Hex(bytes: Buffer | Uint8Array | string): string {
  const buf = typeof bytes === 'string' ? Buffer.from(bytes, 'utf8') : Buffer.from(bytes)
  return createHash('sha256').update(buf).digest('hex')
}

export function verifyArtifactChecksums(input: {
  artifacts: readonly ImmutableArtifact[]
  /** Map of sha256 → raw bytes to verify. Missing entries are skipped (not a tamper). */
  bytesBySha256?:
    | ReadonlyMap<string, Buffer | Uint8Array>
    | Readonly<Record<string, Buffer | Uint8Array>>
}): { ok: true } | { ok: false; detail: string } {
  const map =
    input.bytesBySha256 instanceof Map
      ? input.bytesBySha256
      : new Map(Object.entries(input.bytesBySha256 ?? {}))

  for (const art of input.artifacts) {
    const bytes = map.get(art.sha256)
    if (bytes === undefined) continue
    const digest = sha256Hex(bytes)
    if (digest !== art.sha256.toLowerCase()) {
      return {
        ok: false,
        detail: `Checksum mismatch for artifact ${art.sha256}: got ${digest}`
      }
    }
    if (bytes.byteLength !== art.byteSize) {
      return {
        ok: false,
        detail: `Byte size mismatch for artifact ${art.sha256}: expected ${art.byteSize}, got ${bytes.byteLength}`
      }
    }
  }
  return { ok: true }
}

export interface EvaluatePackageTrustInput {
  manifest: SignedPackageManifest
  trustStore: Ed25519TrustStore
  nowMs: number
  revocations?: readonly RevocationRecord[]
  withdrawals?: readonly WithdrawalRecord[]
  /** Optional artifact bytes keyed by declared sha256 for checksum verification. */
  artifactBytesBySha256?:
    | ReadonlyMap<string, Buffer | Uint8Array>
    | Readonly<Record<string, Buffer | Uint8Array>>
}

export interface EvaluatePackageTrustResult {
  trustLevel: PackageTrustLevel
  detail: string
  keyId: string | null
}

/**
 * Honest trust evaluation — never auto-grants production trust for unsigned / unknown-key packages.
 */
export function evaluatePackageTrust(input: EvaluatePackageTrustInput): EvaluatePackageTrustResult {
  const { manifest, trustStore, nowMs } = input

  const revoked = (input.revocations ?? []).some((r) => r.releaseId === manifest.releaseId)
  if (revoked) {
    return {
      trustLevel: 'revoked',
      detail: `Release ${manifest.releaseId} is revoked`,
      keyId: manifest.signature.keyId ?? null
    }
  }

  const withdrawn = (input.withdrawals ?? []).some((w) => w.releaseId === manifest.releaseId)
  if (withdrawn) {
    return {
      trustLevel: 'withdrawn',
      detail: `Release ${manifest.releaseId} is withdrawn`,
      keyId: manifest.signature.keyId ?? null
    }
  }

  const checksum = verifyArtifactChecksums({
    artifacts: manifest.artifacts,
    bytesBySha256: input.artifactBytesBySha256
  })
  if (!checksum.ok) {
    return { trustLevel: 'tampered', detail: checksum.detail, keyId: manifest.signature.keyId }
  }

  const sig = manifest.signature
  if (!sig?.signature) {
    return {
      trustLevel: 'unsigned',
      detail: 'Manifest has no signature — never treated as production-trusted',
      keyId: sig?.keyId ?? null
    }
  }

  if (sig.algorithm !== ED25519_ALGORITHM) {
    return {
      trustLevel: 'tampered',
      detail: `Unsupported signing algorithm ${sig.algorithm}`,
      keyId: sig.keyId
    }
  }

  const keyResult = findEd25519TrustKey(trustStore, sig.keyId, nowMs)
  if (!keyResult.ok) {
    if (keyResult.reason === 'unknown_key') {
      return {
        trustLevel: 'signed_unknown_key',
        detail: keyResult.detail,
        keyId: sig.keyId
      }
    }
    return {
      trustLevel: 'tampered',
      detail: keyResult.detail,
      keyId: sig.keyId
    }
  }

  const payload = buildPackageManifestSigningPayload(manifest)
  const valid = verifyEd25519Signature({
    payloadUtf8: payload,
    signatureBase64: sig.signature,
    publicKeySpkiBase64: keyResult.key.publicKeySpkiBase64
  })
  if (!valid) {
    return {
      trustLevel: 'tampered',
      detail: 'Signature mismatch or corrupt signature',
      keyId: sig.keyId
    }
  }

  return {
    trustLevel: 'trusted_signed',
    detail: 'Signature and checksums verified against injected trust store',
    keyId: sig.keyId
  }
}

/** Test / fixture helper — sign a manifest with a private key. Never ship keys in production. */
export function signPackageManifest(
  manifest: Omit<SignedPackageManifest, 'signature'> & {
    signature?: Partial<SignedPackageManifest['signature']>
  },
  input: { keyId: string; privateKeyPem: string }
): SignedPackageManifest {
  const withMeta = {
    ...manifest,
    signature: {
      algorithm: ED25519_ALGORITHM,
      keyId: input.keyId,
      signature: null as string | null
    }
  } as SignedPackageManifest
  const signature = signEd25519Payload(
    buildPackageManifestSigningPayload(withMeta),
    input.privateKeyPem
  )
  return {
    ...withMeta,
    signature: {
      algorithm: ED25519_ALGORITHM,
      keyId: input.keyId,
      signature
    }
  }
}
