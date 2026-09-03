import {
  reapplyOverrides,
  type ServiceTimelineSegment,
  type TimelineOverride
} from '../../../../src/shared/serviceUnderstanding/timeline'

function phaseSegment(
  id: string,
  phase: ServiceTimelineSegment['phase'],
  start: number,
  end: number
): ServiceTimelineSegment {
  return {
    id,
    kind: 'PHASE',
    phase,
    startServiceUs: start,
    endServiceUs: end,
    confidence: 0.8,
    evidenceEventIds: [`ev-${id}`],
    linkedResources: [],
    analysisRunId: null,
    configVersion: 'timeline-projection-v1'
  }
}

function override(
  partial: Partial<TimelineOverride> & Pick<TimelineOverride, 'id' | 'kind' | 'targetSegmentIds'>
): TimelineOverride {
  return {
    timelineVersionId: 'tv-1',
    startServiceUs: null,
    endServiceUs: null,
    phase: null,
    note: null,
    createdAt: new Date('2026-01-01'),
    ...partial
  }
}

describe('reapplyOverrides', () => {
  const base = [
    phaseSegment('a', 'WORSHIP', 0, 60_000_000),
    phaseSegment('b', 'SERMON', 60_000_000, 120_000_000)
  ]

  it('relabels a phase segment', () => {
    const { segments, conflicts } = reapplyOverrides(base, [
      override({
        id: 'o1',
        kind: 'relabel',
        targetSegmentIds: ['a'],
        phase: 'PRAYER'
      })
    ])
    expect(conflicts).toHaveLength(0)
    expect(segments[0]?.phase).toBe('PRAYER')
  })

  it('splits a phase segment at startServiceUs', () => {
    const { segments, conflicts } = reapplyOverrides(base, [
      override({
        id: 'o1',
        kind: 'split',
        targetSegmentIds: ['a'],
        startServiceUs: 30_000_000
      })
    ])
    expect(conflicts).toHaveLength(0)
    expect(segments).toHaveLength(3)
    expect(segments[0]?.endServiceUs).toBe(30_000_000)
    expect(segments[1]?.startServiceUs).toBe(30_000_000)
    expect(segments[1]?.phase).toBe('WORSHIP')
  })

  it('merges adjacent phase segments', () => {
    const { segments, conflicts } = reapplyOverrides(base, [
      override({
        id: 'o1',
        kind: 'merge',
        targetSegmentIds: ['a', 'b']
      })
    ])
    expect(conflicts).toHaveLength(0)
    expect(segments).toHaveLength(1)
    expect(segments[0]?.endServiceUs).toBe(120_000_000)
  })

  it('reports missing_segment when anchor is stale', () => {
    const { segments, conflicts } = reapplyOverrides(base, [
      override({
        id: 'o1',
        kind: 'relabel',
        targetSegmentIds: ['missing'],
        phase: 'OFFERING'
      })
    ])
    expect(segments).toHaveLength(2)
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]?.kind).toBe('missing_segment')
    expect(conflicts[0]?.overrideId).toBe('o1')
  })
})
