import {
  buildNoteEvidencePacks,
  draftServiceNotes,
  mergeNotesPolicy
} from '../../../../src/shared/serviceUnderstanding/notes'

describe('note draft (VRS-225)', () => {
  const policy = mergeNotesPolicy()

  it('drafts hierarchical CHUNK / SERMON / SERVICE sections as DRAFT', () => {
    const packs = buildNoteEvidencePacks({
      timeline: [
        {
          id: 'ph-1',
          kind: 'PHASE',
          phase: 'SERMON',
          startServiceUs: 0,
          endServiceUs: 60_000_000
        }
      ],
      topics: [],
      facts: [
        {
          id: 'fact-s',
          kind: 'DISPLAYED_SCRIPTURE',
          status: 'CONFIRMED',
          startServiceUs: 5_000_000,
          endServiceUs: 6_000_000,
          payload: { label: 'John 3:16', resourceId: 'scripture-1' }
        },
        {
          id: 'fact-q',
          kind: 'EXACT_QUOTE',
          status: 'PROPOSED',
          startServiceUs: 10_000_000,
          endServiceUs: 12_000_000,
          payload: { label: 'quote', quoteText: 'walk in love' }
        }
      ],
      tipSegments: [
        {
          id: 'seg-1',
          text: 'We walk in love today. Amen.',
          startServiceUs: 8_000_000,
          endServiceUs: 20_000_000
        }
      ],
      policy
    })

    const doc = draftServiceNotes({
      serviceRunId: 'run-1',
      packs,
      facts: [
        {
          id: 'fact-s',
          kind: 'DISPLAYED_SCRIPTURE',
          status: 'CONFIRMED',
          startServiceUs: 5_000_000,
          endServiceUs: 6_000_000,
          payload: { label: 'John 3:16', resourceId: 'scripture-1' }
        },
        {
          id: 'fact-q',
          kind: 'EXACT_QUOTE',
          status: 'PROPOSED',
          startServiceUs: 10_000_000,
          endServiceUs: 12_000_000,
          payload: { label: 'quote', quoteText: 'walk in love' }
        }
      ],
      policy
    })

    expect(doc.status).toBe('DRAFT')
    expect(doc.sections.some((s) => s.level === 'CHUNK')).toBe(true)
    expect(doc.sections.some((s) => s.level === 'SERMON')).toBe(true)
    expect(doc.sections.some((s) => s.level === 'SERVICE')).toBe(true)

    const claims = doc.sections.flatMap((s) =>
      s.blocks.filter((b) => b.kind === 'claim').map((b) => (b.kind === 'claim' ? b.claim : null))
    )
    expect(claims.length).toBeGreaterThan(0)
    for (const claim of claims) {
      expect(claim!.evidenceIds.length).toBeGreaterThan(0)
    }

    const lists = doc.sections.flatMap((s) => s.blocks.filter((b) => b.kind === 'factual_list'))
    expect(
      lists.some((b) => b.kind === 'factual_list' && b.factualList.listKind === 'scripture')
    ).toBe(true)

    const quotes = doc.sections.flatMap((s) => s.blocks.filter((b) => b.kind === 'exact_quote'))
    expect(
      quotes.some((b) => b.kind === 'exact_quote' && b.exactQuote.quoteText === 'walk in love')
    ).toBe(true)
  })

  it('emits uncertainty when packs are empty', () => {
    const doc = draftServiceNotes({
      serviceRunId: 'run-empty',
      packs: [],
      facts: [],
      policy
    })
    expect(doc.status).toBe('DRAFT')
    const service = doc.sections.find((s) => s.level === 'SERVICE')
    expect(service?.blocks.some((b) => b.kind === 'uncertainty')).toBe(true)
  })
})
