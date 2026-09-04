/**
 * VRS-278 — `resolveCurrentAssignments` and helpers.
 *
 * Verifies that the append-only supersession chain resolves to the tip in
 * every direction the review UI reads it (list, cluster lookup, turn lookup,
 * effective attribution, and chain walk).
 */

import {
  resolveAssignmentChain,
  resolveClusterAssignment,
  resolveCurrentAssignments,
  resolveTurnAssignment,
  resolveTurnEffectiveAssignment
} from '../../../src/shared/speakerIdentity/currentAssignments'
import type { SpeakerAssignment } from '../../../src/shared/speakerIdentity/speakerAssignment'

function makeAssignment(overrides: Partial<SpeakerAssignment>): SpeakerAssignment {
  return {
    id: 'a-1',
    serviceRunId: 'run-1',
    diarizationRunId: 'diar-1',
    serviceParticipantId: 'part-1',
    scope: 'CLUSTER',
    speakerClusterId: 'cl-1',
    speakerTurnId: null,
    source: 'reviewer',
    acceptedFromSuggestionId: null,
    supersedesAssignmentId: null,
    reviewerNoteExcerpt: null,
    createdAt: new Date('2026-09-04T10:00:00Z'),
    ...overrides
  }
}

describe('resolveCurrentAssignments (VRS-278)', () => {
  it('returns every row when nothing has been superseded', () => {
    const a1 = makeAssignment({ id: 'a1' })
    const a2 = makeAssignment({ id: 'a2', speakerClusterId: 'cl-2' })
    expect(resolveCurrentAssignments([a1, a2])).toEqual([a1, a2])
  })

  it('drops rows that later corrections point at', () => {
    const a1 = makeAssignment({ id: 'a1', serviceParticipantId: 'part-a' })
    const a2 = makeAssignment({
      id: 'a2',
      serviceParticipantId: 'part-b',
      supersedesAssignmentId: 'a1'
    })
    expect(resolveCurrentAssignments([a1, a2])).toEqual([a2])
  })

  it('resolves the tip of a multi-step chain', () => {
    const a1 = makeAssignment({ id: 'a1', serviceParticipantId: 'part-a' })
    const a2 = makeAssignment({
      id: 'a2',
      serviceParticipantId: 'part-b',
      supersedesAssignmentId: 'a1'
    })
    const a3 = makeAssignment({
      id: 'a3',
      serviceParticipantId: 'part-c',
      supersedesAssignmentId: 'a2'
    })
    expect(resolveCurrentAssignments([a1, a2, a3])).toEqual([a3])
  })

  it('preserves insertion order among survivors', () => {
    const survivor1 = makeAssignment({ id: 's1', speakerClusterId: 'cl-a' })
    const rootB = makeAssignment({ id: 'root-b', speakerClusterId: 'cl-b' })
    const correctionB = makeAssignment({
      id: 'corr-b',
      speakerClusterId: 'cl-b',
      supersedesAssignmentId: 'root-b'
    })
    const survivor2 = makeAssignment({ id: 's2', speakerClusterId: 'cl-c' })
    const tip = resolveCurrentAssignments([survivor1, rootB, correctionB, survivor2])
    expect(tip.map((a) => a.id)).toEqual(['s1', 'corr-b', 's2'])
  })
})

describe('resolveClusterAssignment / resolveTurnAssignment', () => {
  it('returns the tip cluster assignment for a cluster', () => {
    const a1 = makeAssignment({
      id: 'a1',
      speakerClusterId: 'cl-x',
      serviceParticipantId: 'part-old'
    })
    const a2 = makeAssignment({
      id: 'a2',
      speakerClusterId: 'cl-x',
      serviceParticipantId: 'part-new',
      supersedesAssignmentId: 'a1'
    })
    const found = resolveClusterAssignment([a1, a2], 'cl-x')
    expect(found?.id).toBe('a2')
    expect(found?.serviceParticipantId).toBe('part-new')
  })

  it('returns null when no assignment exists for the cluster', () => {
    expect(resolveClusterAssignment([], 'missing')).toBeNull()
  })

  it('returns the tip turn assignment for a specific turn', () => {
    const t1 = makeAssignment({
      id: 't1',
      scope: 'TURN',
      speakerClusterId: null,
      speakerTurnId: 'turn-1',
      serviceParticipantId: 'part-alpha'
    })
    const t2 = makeAssignment({
      id: 't2',
      scope: 'TURN',
      speakerClusterId: null,
      speakerTurnId: 'turn-1',
      serviceParticipantId: 'part-beta',
      supersedesAssignmentId: 't1'
    })
    const found = resolveTurnAssignment([t1, t2], 'turn-1')
    expect(found?.id).toBe('t2')
    expect(found?.serviceParticipantId).toBe('part-beta')
  })
})

describe('resolveTurnEffectiveAssignment', () => {
  it('prefers a turn-scope override over the cluster-scope assignment', () => {
    const cluster = makeAssignment({
      id: 'cl-1',
      speakerClusterId: 'cluster-a',
      serviceParticipantId: 'part-cluster'
    })
    const perTurn = makeAssignment({
      id: 'turn-1',
      scope: 'TURN',
      speakerClusterId: null,
      speakerTurnId: 'turn-abc',
      serviceParticipantId: 'part-override'
    })
    const effective = resolveTurnEffectiveAssignment([cluster, perTurn], {
      id: 'turn-abc',
      speakerClusterId: 'cluster-a'
    })
    expect(effective?.serviceParticipantId).toBe('part-override')
  })

  it('falls back to the cluster assignment when no per-turn override exists', () => {
    const cluster = makeAssignment({
      id: 'cl-1',
      speakerClusterId: 'cluster-a',
      serviceParticipantId: 'part-cluster'
    })
    const effective = resolveTurnEffectiveAssignment([cluster], {
      id: 'turn-abc',
      speakerClusterId: 'cluster-a'
    })
    expect(effective?.serviceParticipantId).toBe('part-cluster')
  })

  it('returns null when the turn has no cluster and no override', () => {
    const effective = resolveTurnEffectiveAssignment([], {
      id: 'turn-abc',
      speakerClusterId: null
    })
    expect(effective).toBeNull()
  })
})

describe('resolveAssignmentChain', () => {
  it('walks from the tip back to the root', () => {
    const a1 = makeAssignment({ id: 'a1', serviceParticipantId: 'part-1' })
    const a2 = makeAssignment({
      id: 'a2',
      serviceParticipantId: 'part-2',
      supersedesAssignmentId: 'a1'
    })
    const a3 = makeAssignment({
      id: 'a3',
      serviceParticipantId: 'part-3',
      supersedesAssignmentId: 'a2'
    })
    const chain = resolveAssignmentChain([a1, a2, a3], 'a3')
    expect(chain.map((a) => a.id)).toEqual(['a3', 'a2', 'a1'])
  })

  it('returns empty when the leaf id is not present', () => {
    expect(resolveAssignmentChain([], 'missing')).toEqual([])
  })

  it('defends against pathological cycles by not looping forever', () => {
    const a1 = makeAssignment({ id: 'a1', supersedesAssignmentId: 'a2' })
    const a2 = makeAssignment({ id: 'a2', supersedesAssignmentId: 'a1' })
    const chain = resolveAssignmentChain([a1, a2], 'a1')
    // Order-dependent but bounded: exits on the second visit.
    expect(chain.length).toBeLessThanOrEqual(2)
  })
})
