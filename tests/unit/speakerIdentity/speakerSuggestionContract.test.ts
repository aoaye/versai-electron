/**
 * VRS-277 — `SpeakerSuggestion` contract + Zod tests. Enforces the
 * status/resolvedAt/acceptedAssignmentId invariants and the origin ↔
 * confidence/profileVersion rules.
 */

import { speakerSuggestionSchema } from '../../../src/shared/speakerIdentity'

describe('SpeakerSuggestion contract (VRS-277)', () => {
  const manualPending = {
    id: 's-1',
    serviceRunId: 'run-1',
    diarizationRunId: 'diar-1',
    speakerClusterId: 'cluster-1',
    suggestedPersonId: 'person-1',
    origin: 'manual_hint' as const,
    confidence: null,
    profileVersion: null,
    status: 'PENDING' as const,
    acceptedAssignmentId: null,
    rejectedReason: null,
    createdAt: new Date(),
    resolvedAt: null
  }
  const recognitionPending = {
    ...manualPending,
    origin: 'recognition_pending' as const,
    confidence: 0.71,
    profileVersion: 'recognition-profile-v1'
  }

  it('accepts a manual PENDING suggestion', () => {
    expect(speakerSuggestionSchema.safeParse(manualPending).success).toBe(true)
  })

  it('accepts a recognition_pending PENDING suggestion', () => {
    expect(speakerSuggestionSchema.safeParse(recognitionPending).success).toBe(true)
  })

  it('manual_hint may not carry confidence or profileVersion', () => {
    expect(speakerSuggestionSchema.safeParse({ ...manualPending, confidence: 0.9 }).success).toBe(
      false
    )
    expect(
      speakerSuggestionSchema.safeParse({ ...manualPending, profileVersion: 'v1' }).success
    ).toBe(false)
  })

  it('recognition_pending must carry a profileVersion', () => {
    expect(
      speakerSuggestionSchema.safeParse({ ...recognitionPending, profileVersion: null }).success
    ).toBe(false)
  })

  it('ACCEPTED must record acceptedAssignmentId + resolvedAt', () => {
    const good = {
      ...manualPending,
      status: 'ACCEPTED' as const,
      acceptedAssignmentId: 'a-1',
      resolvedAt: new Date()
    }
    expect(speakerSuggestionSchema.safeParse(good).success).toBe(true)
    const missingAssignment = { ...good, acceptedAssignmentId: null }
    expect(speakerSuggestionSchema.safeParse(missingAssignment).success).toBe(false)
    const missingResolvedAt = { ...good, resolvedAt: null }
    expect(speakerSuggestionSchema.safeParse(missingResolvedAt).success).toBe(false)
  })

  it('REJECTED must record rejectedReason + resolvedAt', () => {
    const good = {
      ...manualPending,
      status: 'REJECTED' as const,
      rejectedReason: 'wrong_person' as const,
      resolvedAt: new Date()
    }
    expect(speakerSuggestionSchema.safeParse(good).success).toBe(true)
    const missingReason = { ...good, rejectedReason: null }
    expect(speakerSuggestionSchema.safeParse(missingReason).success).toBe(false)
  })

  it('PENDING must not carry acceptedAssignmentId, rejectedReason, or resolvedAt', () => {
    for (const drift of [
      { acceptedAssignmentId: 'a-1' },
      { rejectedReason: 'wrong_person' as const },
      { resolvedAt: new Date() }
    ]) {
      expect(speakerSuggestionSchema.safeParse({ ...manualPending, ...drift }).success).toBe(false)
    }
  })

  it('STALE must not carry acceptedAssignmentId (it was never accepted)', () => {
    const staleWithAssignment = {
      ...manualPending,
      status: 'STALE' as const,
      acceptedAssignmentId: 'a-1'
    }
    expect(speakerSuggestionSchema.safeParse(staleWithAssignment).success).toBe(false)
    const staleClean = { ...manualPending, status: 'STALE' as const }
    expect(speakerSuggestionSchema.safeParse(staleClean).success).toBe(true)
  })

  it('.strict() rejects biometric drift on suggestion', () => {
    for (const extra of [{ embedding: 'nope' }, { voiceprint: 'nope' }, { displayName: 'x' }]) {
      expect(speakerSuggestionSchema.safeParse({ ...manualPending, ...extra }).success).toBe(false)
    }
  })
})
