import {
  TOPIC_CONSOLIDATION_SCHEMA_VERSION,
  TOPIC_CONSOLIDATION_TASK_VERSION,
  topicConsolidationFixture,
  validateTopicConsolidationProposal
} from '../../../src/shared/structuredGeneration/tasks/topicConsolidation'
import {
  SERMON_TOPIC_TAXONOMY_IDS,
  TOPIC_UNCLASSIFIED
} from '../../../src/shared/serviceUnderstanding/topic/types'

describe('topic consolidation validators (VRS-223)', () => {
  const input = topicConsolidationFixture(
    [
      {
        candidateId: 'cand-1',
        textSnippet: 'grace and mercy',
        evidenceSegmentIds: ['seg-1'],
        scriptureOccurrenceIds: [],
        keywordHitIds: ['sermon:grace']
      }
    ],
    'hash-1'
  )

  it('accepts allowlisted taxonomy decisions', () => {
    const result = validateTopicConsolidationProposal(input, {
      schemaVersion: TOPIC_CONSOLIDATION_SCHEMA_VERSION,
      sourceHash: 'hash-1',
      taskVersion: TOPIC_CONSOLIDATION_TASK_VERSION,
      decisions: [
        {
          candidateId: 'cand-1',
          taxonomyId: 'sermon:grace',
          confidence: 0.6,
          evidenceSegmentIds: ['seg-1']
        }
      ]
    })
    expect(result.ok).toBe(true)
  })

  it('accepts UNCLASSIFIED and abstain', () => {
    const unclassified = validateTopicConsolidationProposal(input, {
      schemaVersion: TOPIC_CONSOLIDATION_SCHEMA_VERSION,
      sourceHash: 'hash-1',
      taskVersion: TOPIC_CONSOLIDATION_TASK_VERSION,
      decisions: [
        {
          candidateId: 'cand-1',
          taxonomyId: TOPIC_UNCLASSIFIED,
          confidence: 0.3,
          evidenceSegmentIds: ['seg-1']
        }
      ]
    })
    expect(unclassified.ok).toBe(true)

    const abstain = validateTopicConsolidationProposal(input, {
      schemaVersion: TOPIC_CONSOLIDATION_SCHEMA_VERSION,
      sourceHash: 'hash-1',
      taskVersion: TOPIC_CONSOLIDATION_TASK_VERSION,
      decisions: [
        {
          candidateId: 'cand-1',
          taxonomyId: 'abstain',
          confidence: 0,
          evidenceSegmentIds: ['seg-1']
        }
      ]
    })
    expect(abstain.ok).toBe(true)
  })

  it('rejects unknown taxonomy ids', () => {
    const result = validateTopicConsolidationProposal(input, {
      schemaVersion: TOPIC_CONSOLIDATION_SCHEMA_VERSION,
      sourceHash: 'hash-1',
      taskVersion: TOPIC_CONSOLIDATION_TASK_VERSION,
      decisions: [
        {
          candidateId: 'cand-1',
          taxonomyId: 'sermon:invented-heresy',
          confidence: 0.9,
          evidenceSegmentIds: ['seg-1']
        }
      ]
    })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => /not allowed|outside closed/i.test(e))).toBe(true)
  })

  it('rejects sensitive identity / doctrine fields', () => {
    const result = validateTopicConsolidationProposal(input, {
      schemaVersion: TOPIC_CONSOLIDATION_SCHEMA_VERSION,
      sourceHash: 'hash-1',
      taskVersion: TOPIC_CONSOLIDATION_TASK_VERSION,
      decisions: [
        {
          candidateId: 'cand-1',
          taxonomyId: 'sermon:grace',
          confidence: 0.6,
          evidenceSegmentIds: ['seg-1']
        }
      ],
      doctrinal: true,
      sensitiveIdentity: 'pastor-name'
    })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => /Forbidden topic field/i.test(e))).toBe(true)
  })

  it('allowlist includes closed taxonomy plus UNCLASSIFIED', () => {
    expect(input.allowedTaxonomyIds).toEqual(
      expect.arrayContaining([...SERMON_TOPIC_TAXONOMY_IDS, TOPIC_UNCLASSIFIED])
    )
  })
})
