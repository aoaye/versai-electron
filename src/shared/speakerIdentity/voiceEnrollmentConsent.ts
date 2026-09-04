/**
 * Reviewed identity contracts (VRS-277) — `VoiceEnrollmentConsent`.
 *
 * **Pre-biometric bookkeeping only.** VRS-277 does not persist voice
 * templates, embeddings, or waveforms. A consent row is a durable record of
 * *permission* to derive a biometric artifact in a later ticket (VRS-280),
 * pinned to a specific recognition profile version so revocation is
 * unambiguous.
 *
 * Consent is append-only in the sense that a re-grant after a revoke
 * inserts a **new row** — status never toggles in place, so the audit trail
 * is intact.
 *
 * Revocation bumps `deletionGenerationOnRevoke` on the row and writes an
 * `IdentityDeletionGeneration { scope: 'CONSENT' }` so downstream stores
 * (VRS-280 templates, VRS-281 adaptation profiles) can invalidate on their
 * next read without needing a runtime signal.
 */

import { z } from 'zod'

export const CONSENT_STATUSES = ['GRANTED', 'REVOKED', 'EXPIRED'] as const
export type ConsentStatus = (typeof CONSENT_STATUSES)[number]

/**
 * The only purpose VRS-277 recognises today. Any additional purpose (e.g.
 * `speaker.recognition.hosted`) is a deliberate product decision, not a
 * runtime option.
 */
export const ENROLLMENT_PURPOSES = ['speaker.recognition.local'] as const
export type EnrollmentPurpose = (typeof ENROLLMENT_PURPOSES)[number]

export interface VoiceEnrollmentConsent {
  readonly id: string
  /** FK → `persons.id`; cascade on delete. */
  readonly personId: string
  readonly purpose: EnrollmentPurpose
  readonly status: ConsentStatus
  /**
   * Recognition profile version pinned at grant time. Freezes the intended
   * VRS-279 profile so revocation and re-grant are unambiguous. Never null.
   */
  readonly profileVersion: string
  readonly grantedAt: Date
  readonly revokedAt: Date | null
  readonly expiresAt: Date | null
  /**
   * Deletion generation recorded at revoke time so downstream stores can
   * invalidate without racing the revoke write. Null while status is
   * `GRANTED` or `EXPIRED`.
   */
  readonly deletionGenerationOnRevoke: number | null
  readonly createdAt: Date
}

export const consentStatusSchema = z.enum(CONSENT_STATUSES)
export const enrollmentPurposeSchema = z.enum(ENROLLMENT_PURPOSES)

/**
 * `.strict()` refuses any smuggled biometric field. superRefine covers the
 * status-transition invariants (`REVOKED` requires revokedAt +
 * deletionGenerationOnRevoke; `GRANTED` requires both null).
 */
export const voiceEnrollmentConsentSchema = z
  .object({
    id: z.string().min(1),
    personId: z.string().min(1),
    purpose: enrollmentPurposeSchema,
    status: consentStatusSchema,
    profileVersion: z.string().min(1),
    grantedAt: z.date(),
    revokedAt: z.date().nullable(),
    expiresAt: z.date().nullable(),
    deletionGenerationOnRevoke: z.number().int().nonnegative().nullable(),
    createdAt: z.date()
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.status === 'GRANTED') {
      if (value.revokedAt !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'GRANTED consent must have null revokedAt',
          path: ['revokedAt']
        })
      }
      if (value.deletionGenerationOnRevoke !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'GRANTED consent must have null deletionGenerationOnRevoke',
          path: ['deletionGenerationOnRevoke']
        })
      }
    }
    if (value.status === 'REVOKED') {
      if (value.revokedAt === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'REVOKED consent must record revokedAt',
          path: ['revokedAt']
        })
      }
      if (value.deletionGenerationOnRevoke === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'REVOKED consent must record deletionGenerationOnRevoke',
          path: ['deletionGenerationOnRevoke']
        })
      }
    }
  })
