import {
  draftServiceNotes,
  mergeNotesPolicy,
  regenerateNoteSections,
  reapplyNoteOverrides,
  type NoteOverride,
  type ServiceNoteDocument
} from '../../../../src/shared/serviceUnderstanding/notes'

function seededDoc(): ServiceNoteDocument {
  const policy = mergeNotesPolicy()
  return draftServiceNotes({
    serviceRunId: 'run-1',
    packs: [
      {
        id: 'pack-1',
        level: 'CHUNK',
        startServiceUs: 0,
        endServiceUs: 10_000_000,
        phase: 'SERMON',
        allowlistedEvidenceIds: ['seg-1'],
        tipSnippets: [
          {
            segmentId: 'seg-1',
            text: 'Original claim source.',
            startServiceUs: 1_000_000,
            endServiceUs: 2_000_000
          }
        ],
        topicOccurrenceIds: [],
        factOccurrenceIds: []
      }
    ],
    facts: [],
    policy
  })
}

describe('note regenerator (VRS-225)', () => {
  it('applies edit_claim and mark_unsupported overrides', () => {
    const doc = seededDoc()
    const claim = doc.sections.flatMap((s) => s.blocks).find((b) => b.kind === 'claim')
    expect(claim?.kind).toBe('claim')
    if (claim?.kind !== 'claim') throw new Error('expected claim')

    const overrides: NoteOverride[] = [
      {
        id: 'ov-1',
        noteVersionId: 'v1',
        kind: 'edit_claim',
        targetClaimId: claim.claim.id,
        payload: { text: 'Edited claim text' },
        createdAt: new Date()
      },
      {
        id: 'ov-2',
        noteVersionId: 'v1',
        kind: 'mark_unsupported',
        targetClaimId: claim.claim.id,
        payload: {},
        createdAt: new Date()
      }
    ]

    const next = reapplyNoteOverrides(doc, overrides)
    const edited = next.sections
      .flatMap((s) => s.blocks)
      .find((b) => b.kind === 'claim' && b.claim.id === claim.claim.id)
    expect(edited?.kind).toBe('claim')
    if (edited?.kind !== 'claim') throw new Error('expected claim')
    expect(edited.claim.text).toBe('Edited claim text')
    expect(edited.claim.unsupported).toBe(true)
  })

  it('preserves locked manual blocks across section regeneration', () => {
    const prior = seededDoc()
    const chunk = prior.sections.find((s) => s.level === 'CHUNK')!
    const locked = reapplyNoteOverrides(prior, [
      {
        id: 'ov-lock',
        noteVersionId: 'v1',
        kind: 'lock_manual',
        targetSectionId: chunk.id,
        payload: { text: 'Operator locked prose' },
        createdAt: new Date()
      }
    ])

    const policy = mergeNotesPolicy()
    const { document, preservedManualBlockIds } = regenerateNoteSections({
      priorDocument: locked,
      sectionIds: [chunk.id],
      packs: [
        {
          id: 'pack-1',
          level: 'CHUNK',
          startServiceUs: 0,
          endServiceUs: 10_000_000,
          phase: 'SERMON',
          allowlistedEvidenceIds: ['seg-1'],
          tipSnippets: [
            {
              segmentId: 'seg-1',
              text: 'Regenerated tip text.',
              startServiceUs: 1_000_000,
              endServiceUs: 2_000_000
            }
          ],
          topicOccurrenceIds: [],
          factOccurrenceIds: []
        }
      ],
      facts: [],
      policy
    })

    expect(document.status).toBe('DRAFT')
    expect(preservedManualBlockIds.length).toBeGreaterThan(0)
    const manuals = document.sections
      .flatMap((s) => s.blocks)
      .filter((b) => b.kind === 'manual_locked')
    expect(
      manuals.some((b) => b.kind === 'manual_locked' && b.manual.text === 'Operator locked prose')
    ).toBe(true)
  })

  it('preserves manuals when pack ids reindex and does not duplicate sections', () => {
    const policy = mergeNotesPolicy()
    const prior = draftServiceNotes({
      serviceRunId: 'run-1',
      packs: [
        {
          id: 'pack-chunk-0-0-10000000',
          level: 'CHUNK',
          startServiceUs: 0,
          endServiceUs: 10_000_000,
          phase: 'SERMON',
          allowlistedEvidenceIds: ['seg-1'],
          tipSnippets: [
            {
              segmentId: 'seg-1',
              text: 'Original claim source.',
              startServiceUs: 1_000_000,
              endServiceUs: 2_000_000
            }
          ],
          topicOccurrenceIds: [],
          factOccurrenceIds: []
        }
      ],
      facts: [],
      policy
    })
    const chunk = prior.sections.find((s) => s.level === 'CHUNK')!
    const locked = reapplyNoteOverrides(prior, [
      {
        id: 'ov-lock',
        noteVersionId: 'v1',
        kind: 'lock_manual',
        targetSectionId: chunk.id,
        payload: { text: 'Survives reindex' },
        createdAt: new Date()
      }
    ])

    // Pack id index shifts (0 → 1) while the time window stays the same.
    const { document, preservedManualBlockIds } = regenerateNoteSections({
      priorDocument: locked,
      sectionIds: [chunk.id],
      packs: [
        {
          id: 'pack-chunk-1-0-10000000',
          level: 'CHUNK',
          startServiceUs: 0,
          endServiceUs: 10_000_000,
          phase: 'SERMON',
          allowlistedEvidenceIds: ['seg-1'],
          tipSnippets: [
            {
              segmentId: 'seg-1',
              text: 'New tip after reindex.',
              startServiceUs: 1_000_000,
              endServiceUs: 2_000_000
            }
          ],
          topicOccurrenceIds: [],
          factOccurrenceIds: []
        }
      ],
      facts: [],
      policy
    })

    expect(preservedManualBlockIds.length).toBeGreaterThan(0)
    expect(document.sections.filter((s) => s.level === 'CHUNK')).toHaveLength(1)
    expect(document.sections.filter((s) => s.level === 'SERMON')).toHaveLength(1)
    expect(document.sections.filter((s) => s.level === 'SERVICE')).toHaveLength(1)
    expect(
      document.sections
        .flatMap((s) => s.blocks)
        .some((b) => b.kind === 'manual_locked' && b.manual.text === 'Survives reindex')
    ).toBe(true)
  })
})
