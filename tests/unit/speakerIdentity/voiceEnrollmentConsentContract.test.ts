/**
 * VRS-277 — `VoiceEnrollmentConsent` contract + Zod tests. Enforces the
 * status/revokedAt/deletionGenerationOnRevoke invariants and reaffirms the
 * "no biometric template columns" rule.
 */

import { voiceEnrollmentConsentSchema } from '../../../src/shared/speakerIdentity'

describe('VoiceEnrollmentConsent contract (VRS-277)', () => {
  const granted = {
    id: 'c-1',
    personId: 'person-1',
    purpose: 'speaker.recognition.local' as const,
    status: 'GRANTED' as const,
    profileVersion: 'recognition-profile-v1',
    grantedAt: new Date(),
    revokedAt: null,
    expiresAt: null,
    deletionGenerationOnRevoke: null,
    createdAt: new Date()
  }

  it('accepts a fresh GRANTED consent', () => {
    expect(voiceEnrollmentConsentSchema.safeParse(granted).success).toBe(true)
  })

  it('GRANTED must have null revokedAt + null deletionGenerationOnRevoke', () => {
    expect(
      voiceEnrollmentConsentSchema.safeParse({ ...granted, revokedAt: new Date() }).success
    ).toBe(false)
    expect(
      voiceEnrollmentConsentSchema.safeParse({ ...granted, deletionGenerationOnRevoke: 1 }).success
    ).toBe(false)
  })

  it('REVOKED requires revokedAt + deletionGenerationOnRevoke', () => {
    const good = {
      ...granted,
      status: 'REVOKED' as const,
      revokedAt: new Date(),
      deletionGenerationOnRevoke: 1
    }
    expect(voiceEnrollmentConsentSchema.safeParse(good).success).toBe(true)
    const missingRevokedAt = { ...good, revokedAt: null }
    expect(voiceEnrollmentConsentSchema.safeParse(missingRevokedAt).success).toBe(false)
    const missingGeneration = { ...good, deletionGenerationOnRevoke: null }
    expect(voiceEnrollmentConsentSchema.safeParse(missingGeneration).success).toBe(false)
  })

  it('profileVersion is required (freezes VRS-279 pin)', () => {
    const bad = { ...granted, profileVersion: '' }
    expect(voiceEnrollmentConsentSchema.safeParse(bad).success).toBe(false)
  })

  it('.strict() rejects biometric template drift', () => {
    for (const extra of [
      { template: 'aGVsbG8=' },
      { embedding: 'x' },
      { templatePayload: 'x' },
      { enrollmentBlob: 'x' }
    ]) {
      expect(voiceEnrollmentConsentSchema.safeParse({ ...granted, ...extra }).success).toBe(false)
    }
  })
})
