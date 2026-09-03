import {
  alignPlanToActual,
  deriveDurationObservation,
  flattenOccurrencesFromLinkedResources,
  flattenOccurrencesFromTimelineSegments,
  type ActualOccurrence,
  type PlanSnapshotItem
} from '../../../../src/shared/serviceUnderstanding/planActual'

function planItem(
  partial: Partial<PlanSnapshotItem> & Pick<PlanSnapshotItem, 'id' | 'position' | 'title' | 'type'>
): PlanSnapshotItem {
  return {
    linkedResourceId: null,
    linkedResourceKind: partial.type,
    plannedDurationServiceUs: null,
    ...partial
  }
}

function occ(
  partial: Partial<ActualOccurrence> &
    Pick<ActualOccurrence, 'id' | 'kind' | 'resourceId' | 'startServiceUs'>
): ActualOccurrence {
  return {
    endServiceUs: null,
    durationServiceUs: null,
    evidenceEventIds: [],
    ...partial
  }
}

describe('alignPlanToActual (VRS-222)', () => {
  it('prefers stable linked-resource IDs over titles', () => {
    const pairs = alignPlanToActual({
      planItems: [
        planItem({
          id: 'p1',
          position: 0,
          type: 'song',
          title: 'Welcome',
          linkedResourceId: 'song-lib-1',
          linkedResourceKind: 'song'
        }),
        planItem({
          id: 'p2',
          position: 1,
          type: 'song',
          title: 'Welcome',
          linkedResourceId: 'song-lib-2',
          linkedResourceKind: 'song'
        })
      ],
      occurrences: [
        occ({
          id: 'occ-0',
          kind: 'song',
          resourceId: 'song-lib-2',
          title: 'Welcome',
          startServiceUs: 1_000_000
        }),
        occ({
          id: 'occ-1',
          kind: 'song',
          resourceId: 'song-lib-1',
          title: 'Welcome',
          startServiceUs: 2_000_000
        })
      ]
    })

    const p1 = pairs.find((p) => p.plannedItemId === 'p1')!
    const p2 = pairs.find((p) => p.plannedItemId === 'p2')!
    expect(p1.actualOccurrenceId).toBe('occ-1')
    expect(p2.actualOccurrenceId).toBe('occ-0')
    expect(p1.evidence.matchBasis).toBe('stable_id')
    expect(p2.observation).toBe('REORDERED')
  })

  it('abstains with UNRESOLVED when duplicate title+type remain among actuals', () => {
    const pairs = alignPlanToActual({
      planItems: [
        planItem({
          id: 'p1',
          position: 0,
          type: 'song',
          title: 'Welcome'
        })
      ],
      occurrences: [
        occ({
          id: 'a',
          kind: 'song',
          resourceId: 'x',
          title: 'Welcome',
          startServiceUs: 1000
        }),
        occ({
          id: 'b',
          kind: 'song',
          resourceId: 'y',
          title: '  welcome ',
          startServiceUs: 2000
        })
      ]
    })

    expect(pairs.find((p) => p.plannedItemId === 'p1')?.observation).toBe('UNRESOLVED')
    expect(pairs.filter((p) => p.observation === 'ADDED')).toHaveLength(2)
  })

  it('marks SKIPPED planned items with no actual match', () => {
    const pairs = alignPlanToActual({
      planItems: [
        planItem({
          id: 'p1',
          position: 0,
          type: 'scripture',
          title: 'John 3:16',
          linkedResourceId: 'scripture-1',
          linkedResourceKind: 'scripture'
        })
      ],
      occurrences: []
    })
    expect(pairs).toHaveLength(1)
    expect(pairs[0]!.observation).toBe('SKIPPED')
  })

  it('marks REPEATED when the same resourceId appears again after a match', () => {
    const pairs = alignPlanToActual({
      planItems: [
        planItem({
          id: 'p1',
          position: 0,
          type: 'song',
          title: 'How Great',
          linkedResourceId: 'song-1',
          linkedResourceKind: 'song'
        })
      ],
      occurrences: [
        occ({
          id: 'o1',
          kind: 'song',
          resourceId: 'song-1',
          title: 'How Great',
          startServiceUs: 1000
        }),
        occ({
          id: 'o2',
          kind: 'song',
          resourceId: 'song-1',
          title: 'How Great',
          startServiceUs: 5000
        })
      ]
    })
    expect(pairs.find((p) => p.plannedItemId === 'p1')?.observation).toBe('MATCHED')
    expect(pairs.find((p) => p.actualOccurrenceId === 'o2')?.observation).toBe('REPEATED')
  })

  it('marks ADDED for unmatched actuals', () => {
    const pairs = alignPlanToActual({
      planItems: [],
      occurrences: [
        occ({
          id: 'o1',
          kind: 'song',
          resourceId: 'adhoc-1',
          title: 'Spontaneous',
          startServiceUs: 1000
        })
      ]
    })
    expect(pairs).toHaveLength(1)
    expect(pairs[0]!.observation).toBe('ADDED')
    expect(pairs[0]!.plannedItemId).toBeNull()
  })

  it('produces a valid actual-only result when there is no plan', () => {
    const pairs = alignPlanToActual({
      planItems: [],
      occurrences: [
        occ({
          id: 'o1',
          kind: 'scripture',
          resourceId: 's1',
          title: 'Psalm 23',
          startServiceUs: 1000
        }),
        occ({
          id: 'o2',
          kind: 'presentation',
          resourceId: 'pr1',
          title: 'Announcements',
          startServiceUs: 2000
        })
      ]
    })
    expect(pairs.every((p) => p.observation === 'ADDED')).toBe(true)
    expect(pairs).toHaveLength(2)
  })

  it('marks REORDERED when matched actual order disagrees with plan order', () => {
    const pairs = alignPlanToActual({
      planItems: [
        planItem({
          id: 'a',
          position: 0,
          type: 'song',
          title: 'A',
          linkedResourceId: 'song-a',
          linkedResourceKind: 'song'
        }),
        planItem({
          id: 'b',
          position: 1,
          type: 'song',
          title: 'B',
          linkedResourceId: 'song-b',
          linkedResourceKind: 'song'
        })
      ],
      occurrences: [
        occ({
          id: 'ob',
          kind: 'song',
          resourceId: 'song-b',
          startServiceUs: 1000
        }),
        occ({
          id: 'oa',
          kind: 'song',
          resourceId: 'song-a',
          startServiceUs: 2000
        })
      ]
    })
    expect(pairs.find((p) => p.plannedItemId === 'b')?.observation).toBe('REORDERED')
    expect(pairs.find((p) => p.plannedItemId === 'a')?.observation).toBe('MATCHED')
  })

  it('derives SHORTER/LONGER only when both durations are known', () => {
    expect(deriveDurationObservation('MATCHED', null, 1000, { durationRatioThreshold: 0.2 })).toBe(
      'MATCHED'
    )
    expect(deriveDurationObservation('MATCHED', 1000, null, { durationRatioThreshold: 0.2 })).toBe(
      'MATCHED'
    )
    expect(deriveDurationObservation('MATCHED', 1000, 500, { durationRatioThreshold: 0.2 })).toBe(
      'SHORTER'
    )
    expect(
      deriveDurationObservation('REORDERED', 1000, 1500, { durationRatioThreshold: 0.2 })
    ).toBe('LONGER')
    expect(deriveDurationObservation('MATCHED', 1000, 1100, { durationRatioThreshold: 0.2 })).toBe(
      'MATCHED'
    )

    const pairs = alignPlanToActual({
      planItems: [
        planItem({
          id: 'p1',
          position: 0,
          type: 'song',
          title: 'Timed',
          linkedResourceId: 'song-t',
          linkedResourceKind: 'song',
          plannedDurationServiceUs: 1_000_000
        })
      ],
      occurrences: [
        occ({
          id: 'o1',
          kind: 'song',
          resourceId: 'song-t',
          startServiceUs: 0,
          endServiceUs: 2_000_000,
          durationServiceUs: 2_000_000
        })
      ]
    })
    expect(pairs[0]!.observation).toBe('LONGER')
  })

  it('flattens linked resources deterministically by start then resourceId', () => {
    const flattened = flattenOccurrencesFromLinkedResources([
      {
        kind: 'song',
        resourceId: 'b',
        startServiceUs: 1000,
        endServiceUs: 2000,
        evidenceEventIds: ['e1']
      },
      {
        kind: 'song',
        resourceId: 'a',
        startServiceUs: 1000,
        endServiceUs: 1500,
        evidenceEventIds: ['e2']
      }
    ])
    expect(flattened.map((o) => o.resourceId)).toEqual(['a', 'b'])
    expect(flattened[0]!.id).toBe('occ-0-song-a-1000')
  })

  it('dedupes the same linked resource attached to multiple timeline segments', () => {
    const flattened = flattenOccurrencesFromTimelineSegments([
      {
        linkedResources: [
          {
            kind: 'song',
            resourceId: 's1',
            title: 'One',
            startServiceUs: 0,
            endServiceUs: 10_000_000,
            evidenceEventIds: ['e1']
          }
        ]
      },
      {
        linkedResources: [
          {
            kind: 'song',
            resourceId: 's1',
            title: 'One',
            startServiceUs: 0,
            endServiceUs: 10_000_000,
            evidenceEventIds: ['e1', 'e2']
          }
        ]
      }
    ])
    expect(flattened).toHaveLength(1)
    expect(flattened[0]!.evidenceEventIds.sort()).toEqual(['e1', 'e2'])
  })
})
