/**
 * Entitlement envelope signing & offline policy (VRS-186).
 * Public keys only in the app — no private signing material ships in production.
 */

import { canonicalizeJson } from '../crypto/canonicalizeJson'
import {
  findEd25519TrustKey,
  generateEd25519KeyPair,
  signEd25519Payload,
  verifyEd25519Signature
} from '../crypto/ed25519'
import { ENTITLEMENT_ENVELOPE_FORMAT_VERSION } from './types'
import type {
  EntitlementSignatureMetadata,
  EntitlementSnapshotEnvelope,
  EntitlementSubjectContext
} from './types'
import { entitlementContextKey } from './types'

export { canonicalizeJson }

/** Client-enforced maximum offline grace (60 days). Envelope may be shorter, never longer. */
export const MAX_OFFLINE_GRACE_MS = 60 * 24 * 60 * 60 * 1000

/** Tolerate NTP / DST fall-back (~1h) before treating as material rollback. */
export const CLOCK_ROLLBACK_TOLERANCE_MS = 2 * 60 * 60 * 1000

export const ENTITLEMENT_SIGNING_ALGORITHM = 'ed25519' as const

export type EntitlementVerifyRejectReason =
  | 'invalid_signature'
  | 'unknown_key'
  | 'key_not_yet_valid'
  | 'key_expired'
  | 'unsupported_algorithm'
  | 'unsupported_version'
  | 'schema_mismatch'
  | 'context_mismatch'
  | 'expired'
  | 'offline_grace_exceeded'
  | 'clock_rollback'
  | 'revoked_device'
  | 'missing_signature'
  | 'corrupt'

export interface EntitlementTrustKey {
  keyId: string
  /** SPKI public key, base64 (no PEM armor required). */
  publicKeySpkiBase64: string
  notBeforeMs: number
  /** null = no upper bound */
  notAfterMs: number | null
}

export interface EntitlementTrustStore {
  keys: readonly EntitlementTrustKey[]
}

export interface EntitlementVerifyOk {
  ok: true
  keyId: string
  offlineDeadlineMs: number
}

export interface EntitlementVerifyFail {
  ok: false
  reason: EntitlementVerifyRejectReason
  detail: string
}

export type EntitlementVerifyResult = EntitlementVerifyOk | EntitlementVerifyFail

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

/** Payload covered by the signature — excludes signature bytes and accessToken. */
export function buildEntitlementSigningPayload(envelope: EntitlementSnapshotEnvelope): string {
  return canonicalizeJson({
    formatVersion: envelope.formatVersion,
    providerKind: envelope.providerKind,
    issuer: envelope.issuer,
    subject: envelope.subject,
    catalogueRevision: envelope.catalogueRevision,
    grants: envelope.grants,
    issuedAtMs: envelope.issuedAtMs,
    refreshAtMs: envelope.refreshAtMs,
    expiresAtMs: envelope.expiresAtMs,
    offlineValidUntilMs: envelope.offlineValidUntilMs,
    product: envelope.product,
    signature: {
      algorithm: envelope.signature.algorithm,
      keyId: envelope.signature.keyId
    }
  })
}

export function stripEntitlementSecrets(
  envelope: EntitlementSnapshotEnvelope
): EntitlementSnapshotEnvelope {
  return {
    ...envelope,
    accessToken: null,
    signature: { ...envelope.signature }
  }
}

export function computeOfflineDeadlineMs(
  envelope: EntitlementSnapshotEnvelope,
  maxGraceMs: number = MAX_OFFLINE_GRACE_MS
): number {
  const clientCap = envelope.issuedAtMs + maxGraceMs
  const signed = envelope.offlineValidUntilMs ?? clientCap
  const expiry = envelope.expiresAtMs ?? Number.POSITIVE_INFINITY
  return Math.min(clientCap, signed, expiry)
}

export function detectClockRollback(input: {
  nowMs: number
  lastVerifiedWallMs: number | null
  /**
   * In-session monotonic only. Do not compare values persisted across process restarts —
   * hrtime resets and would false-trigger rollback after reboot.
   */
  sessionMonotonicMs?: number | null
  lastSessionMonotonicMs?: number | null
  toleranceMs?: number
}): boolean {
  const tolerance = input.toleranceMs ?? CLOCK_ROLLBACK_TOLERANCE_MS
  if (input.lastVerifiedWallMs !== null && input.nowMs + tolerance < input.lastVerifiedWallMs) {
    return true
  }
  // Monotonic should never go backwards within a live session (both values from this process).
  if (
    typeof input.sessionMonotonicMs === 'number' &&
    typeof input.lastSessionMonotonicMs === 'number' &&
    input.sessionMonotonicMs + 1 < input.lastSessionMonotonicMs
  ) {
    return true
  }
  return false
}

function findTrustKey(
  store: EntitlementTrustStore,
  keyId: string,
  nowMs: number
): EntitlementVerifyFail | EntitlementTrustKey {
  const found = findEd25519TrustKey(store, keyId, nowMs)
  if (!found.ok) {
    return { ok: false, reason: found.reason, detail: found.detail }
  }
  return found.key
}

export function verifyEntitlementEnvelope(input: {
  envelope: EntitlementSnapshotEnvelope
  trustStore: EntitlementTrustStore
  expectedContext: EntitlementSubjectContext
  nowMs: number
  lastVerifiedWallMs?: number | null
  sessionMonotonicMs?: number | null
  lastSessionMonotonicMs?: number | null
  maxOfflineGraceMs?: number
}): EntitlementVerifyResult {
  const { envelope, trustStore, expectedContext, nowMs } = input
  const maxGrace = input.maxOfflineGraceMs ?? MAX_OFFLINE_GRACE_MS

  if (!isPlainObject(envelope) || typeof envelope.formatVersion !== 'number') {
    return { ok: false, reason: 'corrupt', detail: 'Envelope is corrupt' }
  }
  if (envelope.formatVersion > ENTITLEMENT_ENVELOPE_FORMAT_VERSION) {
    return {
      ok: false,
      reason: 'unsupported_version',
      detail: `Unsupported envelope version ${envelope.formatVersion}`
    }
  }
  if (!Array.isArray(envelope.grants) || !envelope.product || !envelope.subject) {
    return { ok: false, reason: 'schema_mismatch', detail: 'Envelope schema mismatch' }
  }

  if (entitlementContextKey(envelope.subject) !== entitlementContextKey(expectedContext)) {
    return {
      ok: false,
      reason: 'context_mismatch',
      detail: 'Envelope subject does not match context'
    }
  }

  if (
    detectClockRollback({
      nowMs,
      lastVerifiedWallMs: input.lastVerifiedWallMs ?? null,
      sessionMonotonicMs: input.sessionMonotonicMs,
      lastSessionMonotonicMs: input.lastSessionMonotonicMs
    })
  ) {
    return { ok: false, reason: 'clock_rollback', detail: 'Material clock rollback detected' }
  }

  if (envelope.product.lifecycle === 'revoked_device') {
    return { ok: false, reason: 'revoked_device', detail: 'Device entitlement revoked' }
  }

  const sig = envelope.signature
  if (!sig?.algorithm || !sig.keyId || !sig.signature) {
    return { ok: false, reason: 'missing_signature', detail: 'Envelope signature missing' }
  }
  if (sig.algorithm !== ENTITLEMENT_SIGNING_ALGORITHM) {
    return {
      ok: false,
      reason: 'unsupported_algorithm',
      detail: `Unsupported signing algorithm ${sig.algorithm}`
    }
  }

  const keyOrFail = findTrustKey(trustStore, sig.keyId, nowMs)
  if ('ok' in keyOrFail && keyOrFail.ok === false) return keyOrFail
  const key = keyOrFail as EntitlementTrustKey

  const valid = verifyEd25519Signature({
    payloadUtf8: buildEntitlementSigningPayload(envelope),
    signatureBase64: sig.signature,
    publicKeySpkiBase64: key.publicKeySpkiBase64
  })
  if (!valid) {
    return { ok: false, reason: 'invalid_signature', detail: 'Signature mismatch' }
  }

  const deadline = computeOfflineDeadlineMs(envelope, maxGrace)
  if (nowMs > deadline) {
    if (envelope.expiresAtMs !== null && nowMs > envelope.expiresAtMs) {
      return { ok: false, reason: 'expired', detail: 'Entitlement expired' }
    }
    return {
      ok: false,
      reason: 'offline_grace_exceeded',
      detail: 'Offline grace deadline exceeded'
    }
  }

  return { ok: true, keyId: key.keyId, offlineDeadlineMs: deadline }
}

/** Test / fixture helper — never ship private keys in production builds. */
export function generateEntitlementSigningKeyPair(keyId: string): {
  trustKey: EntitlementTrustKey
  privateKeyPem: string
} {
  return generateEd25519KeyPair(keyId)
}

export function signEntitlementEnvelope(
  envelope: Omit<EntitlementSnapshotEnvelope, 'signature'> & {
    signature?: Partial<EntitlementSignatureMetadata>
  },
  input: { keyId: string; privateKeyPem: string }
): EntitlementSnapshotEnvelope {
  const withMeta: EntitlementSnapshotEnvelope = {
    ...envelope,
    accessToken: envelope.accessToken ?? null,
    signature: {
      algorithm: ENTITLEMENT_SIGNING_ALGORITHM,
      keyId: input.keyId,
      signature: null
    }
  }
  const signature = signEd25519Payload(
    buildEntitlementSigningPayload(withMeta),
    input.privateKeyPem
  )
  return {
    ...withMeta,
    signature: {
      algorithm: ENTITLEMENT_SIGNING_ALGORITHM,
      keyId: input.keyId,
      signature
    }
  }
}

/** Empty compiled trust store — production hosts inject/rotate keys out of band later. */
export function emptyEntitlementTrustStore(): EntitlementTrustStore {
  return { keys: [] }
}
