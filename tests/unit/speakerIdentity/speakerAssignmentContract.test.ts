/**
 * VRS-277 — `SpeakerAssignment` contract + Zod tests. Enforces the append-only
 * correction chain, the scope/id refinement, and the source ↔
 * acceptedFromSuggestionId invariant.
 */

import { speakerAssignmentSchema } from '../../../src/shared/speakerIdentity'

describe('SpeakerAssignment contract (VRS-277)', () => {
  const clusterBase = {
    id: 'a-1',
    serviceRunId: 'run-1',
    diarizationRunId: 'diar-1',
    serviceParticipantId: 'part-1',
    scope: 'CLUSTER' as const,
    speakerClusterId: 'cluster-1',
    speakerTurnId: null,
    source: 'reviewer' as const,
    acceptedFromSuggestionId: null,
    supersedesAssignmentId: null,
    reviewerNoteExcerpt: 'ok',
    createdAt: new Date()
  }
  const turnBase = {
    ...clusterBase,
    scope: 'TURN' as const,
    speakerClusterId: null,
    speakerTurnId: 'turn-1'
  }

  it('accepts a plain reviewer cluster-scope assignment', () => {
    expect(speakerAssignmentSchema.safeParse(clusterBase).success).toBe(true)
  })

  it('accepts a plain reviewer turn-scope assignment', () => {
    expect(speakerAssignmentSchema.safeParse(turnBase).success).toBe(true)
  })

  it('CLUSTER scope requires a non-null clusterId and null turnId', () => {
    expect(
      speakerAssignmentSchema.safeParse({ ...clusterBase, speakerClusterId: null }).success
    ).toBe(false)
    expect(
      speakerAssignmentSchema.safeParse({ ...clusterBase, speakerTurnId: 'turn-1' }).success
    ).toBe(false)
  })

  it('TURN scope requires a non-null turnId', () => {
    expect(speakerAssignmentSchema.safeParse({ ...turnBase, speakerTurnId: null }).success).toBe(
      false
    )
  })

  it('suggestion_accepted assignments must reference the accepted suggestion', () => {
    const noRef = { ...clusterBase, source: 'suggestion_accepted' as const }
    expect(speakerAssignmentSchema.safeParse(noRef).success).toBe(false)
    const withRef = { ...noRef, acceptedFromSuggestionId: 'sugg-1' }
    expect(speakerAssignmentSchema.safeParse(withRef).success).toBe(true)
  })

  it('reviewer-source assignments must not carry acceptedFromSuggestionId', () => {
    const bad = { ...clusterBase, acceptedFromSuggestionId: 'sugg-1' }
    expect(speakerAssignmentSchema.safeParse(bad).success).toBe(false)
  })

  it('correction chain uses supersedesAssignmentId — append-only intent', () => {
    const correction = {
      ...clusterBase,
      id: 'a-2',
      supersedesAssignmentId: 'a-1',
      reviewerNoteExcerpt: 'was mis-assigned'
    }
    expect(speakerAssignmentSchema.safeParse(correction).success).toBe(true)
  })

  it('reviewer note excerpt is capped so long transcript prose cannot leak into identity rows', () => {
    const bad = { ...clusterBase, reviewerNoteExcerpt: 'x'.repeat(201) }
    expect(speakerAssignmentSchema.safeParse(bad).success).toBe(false)
  })

  it('.strict() rejects biometric fields on the assignment row', () => {
    expect(speakerAssignmentSchema.safeParse({ ...clusterBase, embedding: 'nope' }).success).toBe(
      false
    )
    expect(speakerAssignmentSchema.safeParse({ ...clusterBase, voiceprint: 'nope' }).success).toBe(
      false
    )
  })
})
