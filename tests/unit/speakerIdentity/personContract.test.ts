/**
 * VRS-277 — `Person` contract + Zod tests.
 */

import {
  PERSON_ROLE_ALLOWLIST,
  PERSON_STATUSES,
  personDisplayNameSchema,
  personRoleSchema,
  personSchema
} from '../../../src/shared/speakerIdentity'

describe('Person contract (VRS-277)', () => {
  const goodBase = {
    id: 'person-1',
    displayName: 'Sarah',
    role: 'speaker' as const,
    pronounsHint: 'she/her',
    notes: null,
    status: 'ACTIVE' as const,
    deletionGeneration: 0,
    mergedIntoPersonId: null,
    createdAt: new Date(),
    updatedAt: new Date()
  }

  it('accepts a minimal ACTIVE person', () => {
    expect(personSchema.safeParse(goodBase).success).toBe(true)
  })

  it('accepts every allowlisted role', () => {
    for (const role of PERSON_ROLE_ALLOWLIST) {
      expect(personRoleSchema.safeParse(role).success).toBe(true)
    }
  })

  it('rejects unknown roles (protects against silent drift into personality/theology)', () => {
    for (const bad of ['theologian', 'evangelical', 'shy', 'introvert', 'admin', '']) {
      expect(personRoleSchema.safeParse(bad).success).toBe(false)
    }
  })

  it('display name rejects empty, oversized, and multi-line inputs', () => {
    expect(personDisplayNameSchema.safeParse('').success).toBe(false)
    expect(personDisplayNameSchema.safeParse('a'.repeat(121)).success).toBe(false)
    expect(personDisplayNameSchema.safeParse('one\ntwo').success).toBe(false)
    expect(personDisplayNameSchema.safeParse('one\rtwo').success).toBe(false)
    expect(personDisplayNameSchema.safeParse('Sarah O’Malley').success).toBe(true)
    expect(personDisplayNameSchema.safeParse('한국어 이름').success).toBe(true)
  })

  it('.strict() rejects rogue biometric/sensitive fields', () => {
    for (const extra of [
      { embedding: 'aGVsbG8=' },
      { voiceprint: 'oops' },
      { theology: 'baptist' },
      { ethnicity: 'unknown' },
      { emotion: 'sad' },
      { gender: 'x' }
    ]) {
      const parsed = personSchema.safeParse({ ...goodBase, ...extra })
      expect(parsed.success).toBe(false)
    }
  })

  it('every status is enumerated', () => {
    for (const status of PERSON_STATUSES) {
      const parsed = personSchema.safeParse({ ...goodBase, status })
      expect(parsed.success).toBe(true)
    }
  })

  it('deletionGeneration must be a non-negative integer', () => {
    expect(personSchema.safeParse({ ...goodBase, deletionGeneration: -1 }).success).toBe(false)
    expect(personSchema.safeParse({ ...goodBase, deletionGeneration: 1.5 }).success).toBe(false)
    expect(personSchema.safeParse({ ...goodBase, deletionGeneration: 3 }).success).toBe(true)
  })
})
