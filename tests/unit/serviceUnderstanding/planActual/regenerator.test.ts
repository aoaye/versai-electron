import {
  reapplyAlignmentOverrides,
  type AlignmentOverride,
  type AlignmentPair
} from '../../../../src/shared/serviceUnderstanding/planActual'

function pair(
  partial: Partial<AlignmentPair> & Pick<AlignmentPair, 'id' | 'sequence'>
): AlignmentPair {
  return {
    plannedItemId: null,
    actualOccurrenceId: null,
    observation: 'UNRESOLVED',
    confidence: 0.5,
    evidence: { matchBasis: 'none' },
    plannedDurationUs: null,
    actualDurationUs: null,
    ...partial
  }
}

function override(
  partial: Partial<AlignmentOverride> & Pick<AlignmentOverride, 'id' | 'kind' | 'targetPairIds'>
): AlignmentOverride {
  return {
    alignmentVersionId: 'av-1',
    remappedPlannedItemId: null,
    remappedActualOccurrenceId: null,
    note: null,
    createdAt: new Date('2026-01-01'),
    ...partial
  }
}

describe('reapplyAlignmentOverrides (VRS-222)', () => {
  it('confirms an unresolved pair as MATCHED', () => {
    const base = [
      pair({
        id: 'p1',
        sequence: 1,
        plannedItemId: 'plan-a',
        actualOccurrenceId: 'occ-a',
        observation: 'UNRESOLVED'
      })
    ]
    const { pairs, conflicts } = reapplyAlignmentOverrides(base, [
      override({ id: 'o1', kind: 'confirm', targetPairIds: ['p1'] })
    ])
    expect(conflicts).toHaveLength(0)
    expect(pairs[0]?.observation).toBe('MATCHED')
    expect(pairs[0]?.evidence.matchBasis).toBe('override')
  })

  it('unlinks a matched pair into SKIPPED + ADDED', () => {
    const base = [
      pair({
        id: 'p1',
        sequence: 1,
        plannedItemId: 'plan-a',
        actualOccurrenceId: 'occ-a',
        observation: 'MATCHED',
        confidence: 0.9
      })
    ]
    const { pairs, conflicts } = reapplyAlignmentOverrides(base, [
      override({ id: 'o1', kind: 'unlink', targetPairIds: ['p1'] })
    ])
    expect(conflicts).toHaveLength(0)
    expect(pairs.map((p) => p.observation).sort()).toEqual(['ADDED', 'SKIPPED'])
  })

  it('remaps a pair onto different planned/actual ids', () => {
    const base = [
      pair({
        id: 'p1',
        sequence: 1,
        plannedItemId: 'plan-a',
        actualOccurrenceId: 'occ-a',
        observation: 'MATCHED'
      }),
      pair({
        id: 'p2',
        sequence: 2,
        plannedItemId: 'plan-b',
        actualOccurrenceId: 'occ-b',
        observation: 'MATCHED'
      })
    ]
    const { pairs, conflicts } = reapplyAlignmentOverrides(base, [
      override({
        id: 'o1',
        kind: 'remap',
        targetPairIds: ['p1'],
        remappedPlannedItemId: 'plan-a',
        remappedActualOccurrenceId: 'occ-b'
      })
    ])
    expect(conflicts).toHaveLength(0)
    const remapped = pairs.find((p) => p.id === 'p1')
    expect(remapped?.actualOccurrenceId).toBe('occ-b')
    expect(remapped?.observation).toBe('MATCHED')
    const displaced = pairs.find((p) => p.id === 'p2')
    expect(displaced?.actualOccurrenceId).toBeNull()
    expect(displaced?.observation).toBe('SKIPPED')
  })

  it('reports stale_pair when target is missing', () => {
    const { conflicts } = reapplyAlignmentOverrides(
      [
        pair({
          id: 'p1',
          sequence: 1,
          plannedItemId: 'a',
          actualOccurrenceId: 'b',
          observation: 'MATCHED'
        })
      ],
      [override({ id: 'o1', kind: 'confirm', targetPairIds: ['missing'] })]
    )
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]?.kind).toBe('stale_pair')
  })
})
