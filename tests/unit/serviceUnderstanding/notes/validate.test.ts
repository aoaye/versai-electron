import {
  draftServiceNotes,
  mergeNotesPolicy,
  validateNoteDocument,
  type ServiceNoteDocument
} from '../../../../src/shared/serviceUnderstanding/notes'

function baseDoc(overrides?: Partial<ServiceNoteDocument>): ServiceNoteDocument {
  return {
    id: 'doc-1',
    serviceRunId: 'run-1',
    status: 'DRAFT',
    configVersion: 'service-notes-v1',
    sections: [
      {
        id: 'sec-1',
        level: 'CHUNK',
        title: 'Chunk',
        startServiceUs: 0,
        endServiceUs: 10,
        childSectionIds: [],
        blocks: [
          {
            kind: 'claim',
            claim: { id: 'c1', text: 'Hello', evidenceIds: ['seg-1'] }
          }
        ]
      }
    ],
    provenance: {
      featureId: 'service-understanding',
      taskId: 'service-notes',
      configVersion: 'service-notes-v1',
      sourceHashes: {}
    },
    ...overrides
  }
}

describe('note validate (VRS-225)', () => {
  it('accepts claims citing allowlisted evidence', () => {
    const result = validateNoteDocument({
      document: baseDoc(),
      allowlistedEvidenceIds: ['seg-1']
    })
    expect(result.ok).toBe(true)
  })

  it('rejects missing and stale citations', () => {
    const missing = validateNoteDocument({
      document: baseDoc({
        sections: [
          {
            id: 'sec-1',
            level: 'CHUNK',
            title: 'Chunk',
            startServiceUs: 0,
            endServiceUs: 10,
            childSectionIds: [],
            blocks: [{ kind: 'claim', claim: { id: 'c1', text: 'x', evidenceIds: [] } }]
          }
        ]
      }),
      allowlistedEvidenceIds: ['seg-1']
    })
    expect(missing.ok).toBe(false)
    expect(missing.errors.some((e) => /missing evidence/i.test(e))).toBe(true)

    const stale = validateNoteDocument({
      document: baseDoc(),
      allowlistedEvidenceIds: ['other']
    })
    expect(stale.ok).toBe(false)
    expect(stale.errors.some((e) => /unknown\/stale/i.test(e))).toBe(true)
  })

  it('rejects invented scripture lists and paraphrased quotes', () => {
    const invented = validateNoteDocument({
      document: baseDoc({
        sections: [
          {
            id: 'sec-1',
            level: 'CHUNK',
            title: 'Chunk',
            startServiceUs: 0,
            endServiceUs: 10,
            childSectionIds: [],
            blocks: [
              {
                kind: 'factual_list',
                factualList: {
                  id: 'fl-1',
                  listKind: 'scripture',
                  factOccurrenceIds: ['invented-fact']
                }
              }
            ]
          }
        ]
      }),
      allowlistedEvidenceIds: ['invented-fact'],
      facts: []
    })
    expect(invented.ok).toBe(false)
    expect(invented.errors.some((e) => /unknown fact occurrence/i.test(e))).toBe(true)

    const paraphrase = validateNoteDocument({
      document: baseDoc({
        sections: [
          {
            id: 'sec-1',
            level: 'CHUNK',
            title: 'Chunk',
            startServiceUs: 0,
            endServiceUs: 10,
            childSectionIds: [],
            blocks: [
              {
                kind: 'exact_quote',
                exactQuote: {
                  id: 'q1',
                  factOccurrenceId: 'fq-1',
                  quoteText: 'paraphrased',
                  evidenceIds: ['fq-1']
                }
              }
            ]
          }
        ]
      }),
      allowlistedEvidenceIds: ['fq-1'],
      facts: [
        {
          id: 'fq-1',
          kind: 'EXACT_QUOTE',
          status: 'PROPOSED',
          startServiceUs: 0,
          endServiceUs: 1,
          payload: { label: 'q', quoteText: 'exact words' }
        }
      ]
    })
    expect(paraphrase.ok).toBe(false)
    expect(paraphrase.errors.some((e) => /must match fact\.payload\.quoteText/i.test(e))).toBe(true)
  })

  it('validates a deterministic draft against its own allowlist', () => {
    const policy = mergeNotesPolicy()
    const packs = [
      {
        id: 'pack-1',
        level: 'CHUNK' as const,
        startServiceUs: 0,
        endServiceUs: 10_000_000,
        phase: 'SERMON',
        allowlistedEvidenceIds: ['seg-1', 'fact-1'],
        tipSnippets: [
          {
            segmentId: 'seg-1',
            text: 'Grace abounds.',
            startServiceUs: 1_000_000,
            endServiceUs: 2_000_000
          }
        ],
        topicOccurrenceIds: [],
        factOccurrenceIds: ['fact-1']
      }
    ]
    const facts = [
      {
        id: 'fact-1',
        kind: 'DISPLAYED_SCRIPTURE',
        status: 'CONFIRMED',
        startServiceUs: 1_000_000,
        endServiceUs: 2_000_000,
        payload: { label: 'Romans 8:28' }
      }
    ]
    const document = draftServiceNotes({
      serviceRunId: 'run-1',
      packs,
      facts,
      policy
    })
    const allowlisted = [...new Set(packs.flatMap((p) => p.allowlistedEvidenceIds))]
    const result = validateNoteDocument({ document, allowlistedEvidenceIds: allowlisted, facts })
    expect(result.ok).toBe(true)
  })
})
