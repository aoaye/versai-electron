import {
  NOTE_CHUNK_DRAFT_SCHEMA_VERSION,
  NOTE_CHUNK_DRAFT_TASK_VERSION,
  validateNoteChunkDraftProposal,
  type NoteChunkDraftInput
} from '../../../src/shared/structuredGeneration/tasks/noteChunkDraft'
import {
  NOTE_SERMON_CONSOLIDATE_SCHEMA_VERSION,
  NOTE_SERMON_CONSOLIDATE_TASK_VERSION,
  validateNoteSermonConsolidateProposal,
  type NoteSermonConsolidateInput
} from '../../../src/shared/structuredGeneration/tasks/noteSermonConsolidate'
import {
  NOTE_SERVICE_ORGANIZE_SCHEMA_VERSION,
  NOTE_SERVICE_ORGANIZE_TASK_VERSION,
  validateNoteServiceOrganizeProposal,
  type NoteServiceOrganizeInput
} from '../../../src/shared/structuredGeneration/tasks/noteServiceOrganize'

describe('note structured validators (VRS-225)', () => {
  const chunkInput: NoteChunkDraftInput = {
    sourceHash: 'hash-1',
    packs: [
      {
        packId: 'pack-1',
        allowlistedEvidenceIds: ['tip-1', 'fact-1'],
        tipSnippets: [{ segmentId: 'tip-1', text: 'Grace is enough.' }]
      }
    ]
  }

  it('accepts cited chunk claims and rejects missing citations', () => {
    const ok = validateNoteChunkDraftProposal(chunkInput, {
      schemaVersion: NOTE_CHUNK_DRAFT_SCHEMA_VERSION,
      sourceHash: 'hash-1',
      taskVersion: NOTE_CHUNK_DRAFT_TASK_VERSION,
      claims: [{ text: 'Grace is enough.', evidenceIds: ['tip-1'], packId: 'pack-1' }]
    })
    expect(ok.ok).toBe(true)

    const bad = validateNoteChunkDraftProposal(chunkInput, {
      schemaVersion: NOTE_CHUNK_DRAFT_SCHEMA_VERSION,
      sourceHash: 'hash-1',
      taskVersion: NOTE_CHUNK_DRAFT_TASK_VERSION,
      claims: [{ text: 'Grace is enough.', evidenceIds: ['unknown'], packId: 'pack-1' }]
    })
    expect(bad.ok).toBe(false)
  })

  it('rejects invented scripture lists on sermon consolidate', () => {
    const input: NoteSermonConsolidateInput = {
      sourceHash: 'hash-2',
      chunkSectionIds: ['sec-1'],
      allowlistedEvidenceIds: ['tip-1'],
      knownFactOccurrenceIds: ['fact-1']
    }
    const bad = validateNoteSermonConsolidateProposal(input, {
      schemaVersion: NOTE_SERMON_CONSOLIDATE_SCHEMA_VERSION,
      sourceHash: 'hash-2',
      taskVersion: NOTE_SERMON_CONSOLIDATE_TASK_VERSION,
      claims: [{ text: 'Summary', evidenceIds: ['tip-1'] }],
      scriptureFactIds: ['invented'],
      songFactIds: []
    })
    expect(bad.ok).toBe(false)
    expect(bad.errors.some((e) => /Invented/i.test(e))).toBe(true)
  })

  it('rejects publish fields and unknown children on service organize', () => {
    const input: NoteServiceOrganizeInput = {
      sourceHash: 'hash-3',
      sermonSectionId: 'sermon-1',
      chunkSectionIds: ['chunk-1'],
      allowlistedEvidenceIds: ['tip-1'],
      knownFactOccurrenceIds: ['fact-1']
    }
    const forbidden = validateNoteServiceOrganizeProposal(input, {
      schemaVersion: NOTE_SERVICE_ORGANIZE_SCHEMA_VERSION,
      sourceHash: 'hash-3',
      taskVersion: NOTE_SERVICE_ORGANIZE_TASK_VERSION,
      claims: [{ text: 'Org', evidenceIds: ['tip-1'] }],
      orderedChildSectionIds: ['chunk-1'],
      scriptureFactIds: [],
      songFactIds: [],
      publish: true
    })
    expect(forbidden.ok).toBe(false)

    const unknownChild = validateNoteServiceOrganizeProposal(input, {
      schemaVersion: NOTE_SERVICE_ORGANIZE_SCHEMA_VERSION,
      sourceHash: 'hash-3',
      taskVersion: NOTE_SERVICE_ORGANIZE_TASK_VERSION,
      claims: [{ text: 'Org', evidenceIds: ['tip-1'] }],
      orderedChildSectionIds: ['missing-section'],
      scriptureFactIds: [],
      songFactIds: []
    })
    expect(unknownChild.ok).toBe(false)
  })
})
