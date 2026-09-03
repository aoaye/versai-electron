import {
  buildNoteEvidencePacks,
  draftServiceNotes,
  exportNotesJson,
  exportNotesMarkdown,
  mergeNotesPolicy,
  regenerateNoteSections,
  validateNoteDocument,
  type NoteFactOccurrence,
  type NoteTimelineSegment,
  type NoteTopicOccurrence,
  type NoteTranscriptSegment
} from '../../../../src/shared/serviceUnderstanding/notes'

const policy = mergeNotesPolicy({ maxChunkDurationUs: 60_000_000, maxClaimsPerChunk: 5 })

function baseFixtures(): {
  timeline: NoteTimelineSegment[]
  topics: NoteTopicOccurrence[]
  facts: NoteFactOccurrence[]
  tipSegments: NoteTranscriptSegment[]
} {
  return {
    timeline: [
      {
        id: 'tl-1',
        kind: 'PHASE',
        phase: 'SERMON',
        startServiceUs: 0,
        endServiceUs: 120_000_000
      }
    ],
    topics: [
      {
        id: 'topic-1',
        taxonomyId: 'sermon:grace',
        startServiceUs: 10_000_000,
        endServiceUs: 50_000_000
      }
    ],
    facts: [
      {
        id: 'fact-scripture',
        kind: 'DISPLAYED_SCRIPTURE',
        status: 'CONFIRMED',
        startServiceUs: 15_000_000,
        endServiceUs: 20_000_000,
        payload: { label: 'John 3:16', resourceId: 'scripture-1' }
      },
      {
        id: 'fact-quote',
        kind: 'EXACT_QUOTE',
        status: 'PROPOSED',
        startServiceUs: 25_000_000,
        endServiceUs: 30_000_000,
        payload: { label: 'walk in love', quoteText: 'walk in love' }
      },
      {
        id: 'fact-song',
        kind: 'DISPLAYED_SONG',
        status: 'CONFIRMED',
        startServiceUs: 40_000_000,
        endServiceUs: 45_000_000,
        payload: { label: 'Amazing Grace', resourceId: 'song-1' }
      }
    ],
    tipSegments: [
      {
        id: 'tip-1',
        text: 'Grace is the gift. He said walk in love to the church.',
        startServiceUs: 12_000_000,
        endServiceUs: 28_000_000
      },
      {
        id: 'tip-2',
        text: 'We sang Amazing Grace together.',
        startServiceUs: 35_000_000,
        endServiceUs: 48_000_000
      }
    ]
  }
}

describe('service notes packs/draft/validate (VRS-225)', () => {
  it('builds hierarchical bounded packs without unbounded transcript', () => {
    const fx = baseFixtures()
    const packs = buildNoteEvidencePacks({ ...fx, policy })
    expect(packs.length).toBeGreaterThanOrEqual(2)
    const packsWithEvidence = packs.filter((p) => p.allowlistedEvidenceIds.length > 0)
    expect(packsWithEvidence.length).toBeGreaterThan(0)
    for (const pack of packs) {
      expect(pack.endServiceUs - pack.startServiceUs).toBeLessThanOrEqual(policy.maxChunkDurationUs)
      for (const snippet of pack.tipSnippets) {
        expect(snippet.text.length).toBeLessThanOrEqual(policy.maxSnippetChars)
      }
      // Never attach a full unbounded transcript blob on the pack.
      expect((pack as { fullTranscript?: string }).fullTranscript).toBeUndefined()
    }
  })

  it('drafts CHUNK/SERMON/SERVICE sections with cited claims and fact lists', () => {
    const fx = baseFixtures()
    const packs = buildNoteEvidencePacks({ ...fx, policy })
    const doc = draftServiceNotes({
      serviceRunId: 'run-1',
      packs,
      facts: fx.facts,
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
    expect(lists.some((b) => b.kind === 'factual_list' && b.factualList.listKind === 'song')).toBe(
      true
    )

    const quotes = doc.sections.flatMap((s) => s.blocks.filter((b) => b.kind === 'exact_quote'))
    expect(quotes.length).toBeGreaterThan(0)
    expect(
      quotes.every((b) => b.kind === 'exact_quote' && b.exactQuote.quoteText === 'walk in love')
    ).toBe(true)

    const allow = new Set(packs.flatMap((p) => p.allowlistedEvidenceIds))
    const validation = validateNoteDocument({
      document: doc,
      allowlistedEvidenceIds: allow,
      facts: fx.facts
    })
    expect(validation.ok).toBe(true)
  })

  it('rejects missing citations and invented scripture lists', () => {
    const fx = baseFixtures()
    const packs = buildNoteEvidencePacks({ ...fx, policy })
    const doc = draftServiceNotes({
      serviceRunId: 'run-1',
      packs,
      facts: fx.facts,
      policy
    })
    const allow = new Set(packs.flatMap((p) => p.allowlistedEvidenceIds))

    const badCitation = structuredClone(doc)
    const claimBlock = badCitation.sections.flatMap((s) => s.blocks).find((b) => b.kind === 'claim')
    if (claimBlock && claimBlock.kind === 'claim') {
      claimBlock.claim.evidenceIds = ['not-in-allowlist']
    }
    expect(
      validateNoteDocument({
        document: badCitation,
        allowlistedEvidenceIds: allow,
        facts: fx.facts
      }).ok
    ).toBe(false)

    const invented = structuredClone(doc)
    invented.sections[0]!.blocks.push({
      kind: 'factual_list',
      factualList: {
        id: 'fake',
        listKind: 'scripture',
        factOccurrenceIds: ['invented-fact']
      }
    })
    expect(
      validateNoteDocument({ document: invented, allowlistedEvidenceIds: allow, facts: fx.facts })
        .ok
    ).toBe(false)
  })

  it('rejects rewritten quote text', () => {
    const fx = baseFixtures()
    const packs = buildNoteEvidencePacks({ ...fx, policy })
    const doc = draftServiceNotes({
      serviceRunId: 'run-1',
      packs,
      facts: fx.facts,
      policy
    })
    const allow = new Set(packs.flatMap((p) => p.allowlistedEvidenceIds))
    const rewritten = structuredClone(doc)
    const quote = rewritten.sections.flatMap((s) => s.blocks).find((b) => b.kind === 'exact_quote')
    if (quote && quote.kind === 'exact_quote') {
      quote.exactQuote.quoteText = 'walk in perfect love forever'
    }
    const result = validateNoteDocument({
      document: rewritten,
      allowlistedEvidenceIds: allow,
      facts: fx.facts
    })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => /quoteText|match/i.test(e))).toBe(true)
  })

  it('preserves locked manual blocks across section regeneration', () => {
    const fx = baseFixtures()
    const packs = buildNoteEvidencePacks({ ...fx, policy })
    const doc = draftServiceNotes({
      serviceRunId: 'run-1',
      packs,
      facts: fx.facts,
      policy
    })
    const chunk = doc.sections.find((s) => s.level === 'CHUNK')!
    chunk.blocks.push({
      kind: 'manual_locked',
      manual: { id: 'manual-1', text: 'Operator annotation' }
    })

    const { document, preservedManualBlockIds } = regenerateNoteSections({
      priorDocument: doc,
      sectionIds: [chunk.id],
      packs,
      facts: fx.facts,
      policy
    })
    expect(preservedManualBlockIds).toContain('manual-1')
    const manuals = document.sections.flatMap((s) =>
      s.blocks.filter((b) => b.kind === 'manual_locked')
    )
    expect(
      manuals.some((b) => b.kind === 'manual_locked' && b.manual.text === 'Operator annotation')
    ).toBe(true)
    expect(document.status).toBe('DRAFT')
    expect(document.provenance.sourceHashes.regeneratedSectionCount).toBeDefined()
  })

  it('exports markdown and json with evidence refs locally', () => {
    const fx = baseFixtures()
    const packs = buildNoteEvidencePacks({ ...fx, policy })
    const doc = draftServiceNotes({
      serviceRunId: 'run-1',
      packs,
      facts: fx.facts,
      policy
    })
    const md = exportNotesMarkdown(doc)
    expect(md).toContain('Service notes')
    expect(md).toContain('evidence:')
    const json = exportNotesJson(doc)
    const parsed = JSON.parse(json)
    expect(parsed.serviceRunId).toBe('run-1')
    expect(parsed.sections.length).toBeGreaterThan(0)
  })
})
