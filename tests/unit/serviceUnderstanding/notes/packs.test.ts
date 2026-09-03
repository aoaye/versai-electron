import {
  buildNoteEvidencePacks,
  mergeNotesPolicy
} from '../../../../src/shared/serviceUnderstanding/notes'

describe('note evidence packs (VRS-225)', () => {
  const policy = mergeNotesPolicy({ maxChunkDurationUs: 60_000_000, maxSnippetChars: 40 })

  it('builds bounded phase windows with allowlisted tip/topic/fact ids', () => {
    const packs = buildNoteEvidencePacks({
      timeline: [
        {
          id: 'ph-1',
          kind: 'PHASE',
          phase: 'SERMON',
          startServiceUs: 0,
          endServiceUs: 120_000_000
        }
      ],
      topics: [
        {
          id: 'topic-1',
          taxonomyId: 'grace',
          startServiceUs: 10_000_000,
          endServiceUs: 50_000_000
        }
      ],
      facts: [
        {
          id: 'fact-1',
          kind: 'DISPLAYED_SCRIPTURE',
          status: 'CONFIRMED',
          startServiceUs: 20_000_000,
          endServiceUs: 25_000_000,
          payload: { label: 'John 3:16' }
        }
      ],
      tipSegments: [
        {
          id: 'seg-1',
          text: 'God is faithful and His mercies are new every morning for His people.',
          startServiceUs: 15_000_000,
          endServiceUs: 30_000_000
        },
        {
          id: 'seg-out',
          text: 'outside window',
          startServiceUs: 200_000_000,
          endServiceUs: 210_000_000
        }
      ],
      policy
    })

    expect(packs.length).toBe(2)
    expect(packs.every((p) => p.level === 'CHUNK')).toBe(true)
    expect(packs[0]!.endServiceUs - packs[0]!.startServiceUs).toBeLessThanOrEqual(
      policy.maxChunkDurationUs
    )

    const first = packs[0]!
    expect(first.allowlistedEvidenceIds).toContain('seg-1')
    expect(first.allowlistedEvidenceIds).toContain('topic-1')
    expect(first.allowlistedEvidenceIds).toContain('fact-1')
    expect(first.allowlistedEvidenceIds).not.toContain('seg-out')
    expect(first.tipSnippets[0]!.text.length).toBeLessThanOrEqual(policy.maxSnippetChars)
  })

  it('does not emit an unbounded full-transcript pack', () => {
    const packs = buildNoteEvidencePacks({
      timeline: [],
      topics: [],
      facts: [],
      tipSegments: [
        {
          id: 'seg-1',
          text: 'alone tip without windows',
          startServiceUs: 0,
          endServiceUs: 10_000_000
        }
      ],
      policy
    })
    expect(packs).toEqual([])
  })
})
