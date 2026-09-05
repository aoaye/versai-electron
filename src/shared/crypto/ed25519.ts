/**
 * Ed25519 verify (+ test-only sign/keygen helpers).
 * Node-only — import from `shared/crypto/ed25519` deep path, never from the crypto barrel.
 */

import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto'

export const ED25519_ALGORITHM = 'ed25519' as const

export interface Ed25519TrustKey {
  keyId: string
  /** SPKI public key, base64 (no PEM armor required). */
  publicKeySpkiBase64: string
  notBeforeMs: number
  /** null = no upper bound */
  notAfterMs: number | null
}

export interface Ed25519TrustStore {
  keys: readonly Ed25519TrustKey[]
}

export function emptyEd25519TrustStore(): Ed25519TrustStore {
  return { keys: [] }
}

export function findEd25519TrustKey(
  store: Ed25519TrustStore,
  keyId: string,
  nowMs: number
):
  | { ok: true; key: Ed25519TrustKey }
  | { ok: false; reason: 'unknown_key' | 'key_not_yet_valid' | 'key_expired'; detail: string } {
  const key = store.keys.find((k) => k.keyId === keyId)
  if (!key) {
    return { ok: false, reason: 'unknown_key', detail: `Unknown signing key ${keyId}` }
  }
  if (nowMs < key.notBeforeMs) {
    return { ok: false, reason: 'key_not_yet_valid', detail: `Key ${keyId} not yet valid` }
  }
  if (key.notAfterMs !== null && nowMs > key.notAfterMs) {
    return { ok: false, reason: 'key_expired', detail: `Key ${keyId} expired` }
  }
  return { ok: true, key }
}

/** Verify an Ed25519 signature over a UTF-8 payload. */
export function verifyEd25519Signature(input: {
  payloadUtf8: string
  signatureBase64: string
  publicKeySpkiBase64: string
}): boolean {
  try {
    const publicKey = createPublicKey({
      key: Buffer.from(input.publicKeySpkiBase64, 'base64'),
      format: 'der',
      type: 'spki'
    })
    return verify(
      null,
      Buffer.from(input.payloadUtf8, 'utf8'),
      publicKey,
      Buffer.from(input.signatureBase64, 'base64')
    )
  } catch {
    return false
  }
}

/** Test / fixture helper — never ship private keys in production builds. */
export function generateEd25519KeyPair(keyId: string): {
  trustKey: Ed25519TrustKey
  privateKeyPem: string
} {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const spki = publicKey.export({ type: 'spki', format: 'der' }) as Buffer
  return {
    trustKey: {
      keyId,
      publicKeySpkiBase64: spki.toString('base64'),
      notBeforeMs: 0,
      notAfterMs: null
    },
    privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
  }
}

/** Test / fixture helper — never ship private keys in production builds. */
export function signEd25519Payload(payloadUtf8: string, privateKeyPem: string): string {
  const privateKey = createPrivateKey(privateKeyPem)
  return sign(null, Buffer.from(payloadUtf8, 'utf8'), privateKey).toString('base64')
}
