/**
 * VRS-277 — `IdentityDeletionGeneration` contract + Zod tests, plus the
 * monotonic `nextIdentityDeletionGeneration` helper.
 */

import {
  IDENTITY_CASCADE_TARGETS,
  IDENTITY_DELETION_REASONS,
  identityCascadeTargets,
  identityDeletionGenerationSchema,
  nextIdentityDeletionGeneration
} from '../../../src/shared/speakerIdentity'

describe('IdentityDeletionGeneration contract (VRS-277)', () => {
  const good = {
    id: 'g-1',
    scope: 'PERSON' as const,
    scopeId: 'person-1',
    generation: 1,
    cascadeTargets: [...IDENTITY_CASCADE_TARGETS],
    reason: 'person_deleted' as const,
    createdAt: new Date()
  }

  it('accepts a full generation row', () => {
    expect(identityDeletionGenerationSchema.safeParse(good).success).toBe(true)
  })

  it('rejects generation 0 (bookkeeping is 1-based for observable deletions)', () => {
    expect(identityDeletionGenerationSchema.safeParse({ ...good, generation: 0 }).success).toBe(
      false
    )
  })

  it('requires at least one cascade target so the cascade contract is not silently empty', () => {
    expect(
      identityDeletionGenerationSchema.safeParse({ ...good, cascadeTargets: [] }).success
    ).toBe(false)
  })

  it('rejects out-of-vocabulary cascade targets', () => {
    expect(
      identityDeletionGenerationSchema.safeParse({
        ...good,
        cascadeTargets: ['made_up_table']
      }).success
    ).toBe(false)
  })

  it('every reason in the enum parses', () => {
    for (const reason of IDENTITY_DELETION_REASONS) {
      expect(identityDeletionGenerationSchema.safeParse({ ...good, reason }).success).toBe(true)
    }
  })

  it('nextIdentityDeletionGeneration is monotonic and rejects negatives / floats', () => {
    expect(nextIdentityDeletionGeneration(0)).toBe(1)
    expect(nextIdentityDeletionGeneration(41)).toBe(42)
    expect(() => nextIdentityDeletionGeneration(-1)).toThrow()
    expect(() => nextIdentityDeletionGeneration(1.5)).toThrow()
  })

  it('identityCascadeTargets returns the full manifest with reserved future stores', () => {
    const targets = identityCascadeTargets()
    expect(targets).toEqual(IDENTITY_CASCADE_TARGETS)
    // Reserved future stores are present so no VRS-280/281/283 ticket can
    // silently forget to invalidate them.
    expect(targets).toContain('voice_biometric_templates')
    expect(targets).toContain('speaker_adaptation_profiles')
    expect(targets).toContain('graph_person_edges')
  })
})
