import {
  FACT_EXTRACTION_SCHEMA_VERSION,
  FACT_EXTRACTION_TASK_VERSION,
  validateFactExtractionProposal,
  type FactExtractionInput
} from '../../../src/shared/structuredGeneration/tasks/factExtraction'

const input: FactExtractionInput = {
  sourceHash: 'hash-1',
  windows: [{ segmentId: 'seg-1', text: 'He said "walk in love" and we will pray.' }]
}

describe('fact-extraction structured validators (VRS-224)', () => {
  it('accepts conserved quote candidates', () => {
    const result = validateFactExtractionProposal(input, {
      schemaVersion: FACT_EXTRACTION_SCHEMA_VERSION,
      sourceHash: 'hash-1',
      taskVersion: FACT_EXTRACTION_TASK_VERSION,
      candidates: [
        {
          kind: 'EXACT_QUOTE',
          evidenceSegmentIds: ['seg-1'],
          quoteText: 'walk in love',
          confidence: 0.9
        }
      ]
    })
    expect(result.ok).toBe(true)
  })

  it('rejects rewritten quotes', () => {
    const result = validateFactExtractionProposal(input, {
      schemaVersion: FACT_EXTRACTION_SCHEMA_VERSION,
      sourceHash: 'hash-1',
      taskVersion: FACT_EXTRACTION_TASK_VERSION,
      candidates: [
        {
          kind: 'EXACT_QUOTE',
          evidenceSegmentIds: ['seg-1'],
          quoteText: 'walk in perfect love forever',
          confidence: 0.9
        }
      ]
    })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => /byte-equivalent|quoteText/i.test(e))).toBe(true)
  })

  it('rejects unknown kinds', () => {
    const result = validateFactExtractionProposal(input, {
      schemaVersion: FACT_EXTRACTION_SCHEMA_VERSION,
      sourceHash: 'hash-1',
      taskVersion: FACT_EXTRACTION_TASK_VERSION,
      candidates: [
        {
          kind: 'INVENTED_KIND',
          evidenceSegmentIds: ['seg-1'],
          confidence: 0.5
        }
      ]
    })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => /Unknown kind/i.test(e))).toBe(true)
  })

  it('rejects missing evidence and task-creation fields', () => {
    const missingEvidence = validateFactExtractionProposal(input, {
      schemaVersion: FACT_EXTRACTION_SCHEMA_VERSION,
      sourceHash: 'hash-1',
      taskVersion: FACT_EXTRACTION_TASK_VERSION,
      candidates: [{ kind: 'DECISION', evidenceSegmentIds: [], confidence: 0.5 }]
    })
    expect(missingEvidence.ok).toBe(false)

    const forbidden = validateFactExtractionProposal(input, {
      schemaVersion: FACT_EXTRACTION_SCHEMA_VERSION,
      sourceHash: 'hash-1',
      taskVersion: FACT_EXTRACTION_TASK_VERSION,
      candidates: [
        {
          kind: 'ACTION_ITEM',
          evidenceSegmentIds: ['seg-1'],
          confidence: 0.5,
          createTask: true
        }
      ]
    })
    expect(forbidden.ok).toBe(false)
    expect(forbidden.errors.some((e) => /Forbidden/i.test(e))).toBe(true)
  })
})
