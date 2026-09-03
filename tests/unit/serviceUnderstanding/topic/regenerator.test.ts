import { reapplyTopicOverrides } from '../../../../src/shared/serviceUnderstanding/topic/regenerator'
import type {
  TopicOccurrence,
  TopicOverride
} from '../../../../src/shared/serviceUnderstanding/topic/types'

function baseOccurrence(overrides?: Partial<TopicOccurrence>): TopicOccurrence {
  return {
    id: 'topic-1',
    sequence: 1,
    taxonomyId: 'sermon:grace',
    startServiceUs: 0,
    endServiceUs: 100_000_000,
    confidence: 0.7,
    evidence: {
      evidenceSegmentIds: ['seg-a', 'seg-b'],
      scriptureOccurrenceIds: ['scripture-1']
    },
    relatedOccurrenceIds: [],
    configVersion: 'topic-detector-v1',
    ...overrides
  }
}

function override(partial: Partial<TopicOverride> & Pick<TopicOverride, 'kind'>): TopicOverride {
  return {
    id: 'ov-1',
    topicVersionId: 'ver-1',
    targetOccurrenceIds: ['topic-1'],
    createdAt: new Date(),
    ...partial
  }
}

describe('topic regenerator (VRS-223)', () => {
  it('relabels taxonomy while preserving evidence segment ids', () => {
    const { occurrences, conflicts } = reapplyTopicOverrides(
      [baseOccurrence()],
      [override({ kind: 'relabel', relabelTaxonomyId: 'sermon:faith' })]
    )
    expect(conflicts).toHaveLength(0)
    expect(occurrences).toHaveLength(1)
    expect(occurrences[0]!.taxonomyId).toBe('sermon:faith')
    expect(occurrences[0]!.evidence.evidenceSegmentIds).toEqual(['seg-a', 'seg-b'])
    expect(occurrences[0]!.evidence.scriptureOccurrenceIds).toEqual(['scripture-1'])
  })

  it('splits an occurrence at a service boundary', () => {
    const { occurrences, conflicts } = reapplyTopicOverrides(
      [baseOccurrence()],
      [override({ kind: 'split', splitAtServiceUs: 40_000_000 })]
    )
    expect(conflicts).toHaveLength(0)
    expect(occurrences).toHaveLength(2)
    expect(occurrences[0]!.endServiceUs).toBe(40_000_000)
    expect(occurrences[1]!.startServiceUs).toBe(40_000_000)
    expect(occurrences[0]!.evidence.evidenceSegmentIds).toContain('seg-a')
    expect(occurrences[1]!.evidence.evidenceSegmentIds).toContain('seg-a')
  })

  it('merges adjacent same-taxonomy occurrences', () => {
    const second = baseOccurrence({
      id: 'topic-2',
      sequence: 2,
      startServiceUs: 100_000_000,
      endServiceUs: 180_000_000,
      evidence: {
        evidenceSegmentIds: ['seg-c'],
        scriptureOccurrenceIds: []
      }
    })
    const { occurrences, conflicts } = reapplyTopicOverrides(
      [baseOccurrence(), second],
      [
        override({
          id: 'ov-merge',
          kind: 'merge',
          targetOccurrenceIds: ['topic-1', 'topic-2']
        })
      ]
    )
    expect(conflicts).toHaveLength(0)
    expect(occurrences).toHaveLength(1)
    expect(occurrences[0]!.startServiceUs).toBe(0)
    expect(occurrences[0]!.endServiceUs).toBe(180_000_000)
    expect(occurrences[0]!.evidence.evidenceSegmentIds).toEqual(
      expect.arrayContaining(['seg-a', 'seg-b', 'seg-c'])
    )
  })

  it('dismisses targeted occurrences', () => {
    const { occurrences, conflicts } = reapplyTopicOverrides(
      [baseOccurrence(), baseOccurrence({ id: 'topic-2', sequence: 2 })],
      [override({ kind: 'dismiss', targetOccurrenceIds: ['topic-1'] })]
    )
    expect(conflicts).toHaveLength(0)
    expect(occurrences).toHaveLength(1)
    expect(occurrences[0]!.id).toBe('topic-2')
  })

  it('records conflicts for stale override targets', () => {
    const { occurrences, conflicts } = reapplyTopicOverrides(
      [baseOccurrence()],
      [
        override({
          kind: 'relabel',
          targetOccurrenceIds: ['missing'],
          relabelTaxonomyId: 'sermon:faith'
        })
      ]
    )
    expect(occurrences).toHaveLength(1)
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]!.kind).toBe('missing_occurrence')
  })
})
