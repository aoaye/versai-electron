/**
 * VRS-277 — `ServiceParticipant` contract + Zod tests.
 */

import {
  assertParticipantDisplayLabel,
  participantDisplayLabelSchema,
  serviceParticipantSchema
} from '../../../src/shared/speakerIdentity'

describe('ServiceParticipant contract (VRS-277)', () => {
  const anonymousBase = {
    id: 'p-1',
    serviceRunId: 'run-1',
    kind: 'ANONYMOUS' as const,
    personId: null,
    displayLabel: 'Participant A',
    createdAt: new Date(),
    updatedAt: new Date()
  }
  const linkedBase = { ...anonymousBase, kind: 'PERSON_LINKED' as const, personId: 'person-1' }

  it('accepts an anonymous participant', () => {
    expect(serviceParticipantSchema.safeParse(anonymousBase).success).toBe(true)
  })

  it('accepts a person-linked participant', () => {
    expect(serviceParticipantSchema.safeParse(linkedBase).success).toBe(true)
  })

  it('PERSON_LINKED must have a non-null personId', () => {
    const bad = { ...linkedBase, personId: null }
    expect(serviceParticipantSchema.safeParse(bad).success).toBe(false)
  })

  it('ANONYMOUS must have a null personId', () => {
    const bad = { ...anonymousBase, personId: 'person-1' }
    expect(serviceParticipantSchema.safeParse(bad).success).toBe(false)
  })

  describe('displayLabel collision guard', () => {
    it('accepts sensible operator labels', () => {
      for (const good of ['Participant A', 'Guest 1', 'Pastor', 'Speaker Zero', 'Deacon Q']) {
        expect(participantDisplayLabelSchema.safeParse(good).success).toBe(true)
        expect(() => assertParticipantDisplayLabel(good)).not.toThrow()
      }
    })

    it('rejects labels that would collide with anonymous VRS-276 cluster labels', () => {
      for (const bad of ['unknown', 'speaker_a', 'speaker_1', 'cluster_foo', 'cluster_x1']) {
        expect(participantDisplayLabelSchema.safeParse(bad).success).toBe(false)
        expect(() => assertParticipantDisplayLabel(bad)).toThrow()
      }
    })

    it('rejects empty, oversized, and multi-line labels', () => {
      expect(participantDisplayLabelSchema.safeParse('').success).toBe(false)
      expect(participantDisplayLabelSchema.safeParse('a'.repeat(121)).success).toBe(false)
      expect(participantDisplayLabelSchema.safeParse('one\ntwo').success).toBe(false)
    })
  })

  it('.strict() rejects rogue biometric fields on participant', () => {
    for (const extra of [{ embedding: 'nope' }, { voiceprint: 'nope' }, { theology: 'baptist' }]) {
      expect(serviceParticipantSchema.safeParse({ ...anonymousBase, ...extra }).success).toBe(false)
    }
  })
})
