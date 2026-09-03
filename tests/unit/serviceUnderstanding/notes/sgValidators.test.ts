import {
  validateNoteChunkDraftProposal,
  NOTE_CHUNK_DRAFT_TASK_VERSION,
  NOTE_CHUNK_DRAFT_SCHEMA_VERSION
} from '../../../../src/shared/structuredGeneration/tasks/noteChunkDraft'
import {
  validateNoteSermonConsolidateProposal,
  NOTE_SERMON_CONSOLIDATE_TASK_VERSION,
  NOTE_SERMON_CONSOLIDATE_SCHEMA_VERSION
} from '../../../../src/shared/structuredGeneration/tasks/noteSermonConsolidate'
import {
  validateNoteServiceOrganizeProposal,
  NOTE_SERVICE_ORGANIZE_TASK_VERSION,
  NOTE_SERVICE_ORGANIZE_SCHEMA_VERSION
} from '../../../../src/shared/structuredGeneration/tasks/noteServiceOrganize'
import { getStructuredTask } from '../../../../src/shared/structuredGeneration/taskRegistry'

describe('note SG validators (VRS-225)', () => {
  it('registers the three note tasks', () => {
    expect(getStructuredTask('note-chunk-draft').id).toBe('note-chunk-draft')
    expect(getStructuredTask('note-sermon-consolidate').id).toBe('note-sermon-consolidate')
    expect(getStructuredTask('note-service-organize').id).toBe('note-service-organize')
  })

  it('accepts a conserving chunk draft and rejects non-allowlisted citations', () => {
    const input = {
      packs: [{ packId: 'pack-1', allowlistedEvidenceIds: ['seg-1'], tipSnippets: [] }],
      sourceHash: 'hash-1'
    }
    const ok = validateNoteChunkDraftProposal(input, {
      schemaVersion: NOTE_CHUNK_DRAFT_SCHEMA_VERSION,
      sourceHash: 'hash-1',
      taskVersion: NOTE_CHUNK_DRAFT_TASK_VERSION,
      claims: [{ text: 'Claim', evidenceIds: ['seg-1'], packId: 'pack-1' }]
    })
    expect(ok.ok).toBe(true)

    const bad = validateNoteChunkDraftProposal(input, {
      schemaVersion: NOTE_CHUNK_DRAFT_SCHEMA_VERSION,
      sourceHash: 'hash-1',
      taskVersion: NOTE_CHUNK_DRAFT_TASK_VERSION,
      claims: [{ text: 'Claim', evidenceIds: ['invented'], packId: 'pack-1' }]
    })
    expect(bad.ok).toBe(false)
  })

  it('rejects invented scripture/song fact ids in sermon consolidate', () => {
    const input = {
      chunkSectionIds: ['c1'],
      allowlistedEvidenceIds: ['seg-1'],
      knownFactOccurrenceIds: ['fact-1'],
      sourceHash: 'hash-2'
    }
    const ok = validateNoteSermonConsolidateProposal(input, {
      schemaVersion: NOTE_SERMON_CONSOLIDATE_SCHEMA_VERSION,
      sourceHash: 'hash-2',
      taskVersion: NOTE_SERMON_CONSOLIDATE_TASK_VERSION,
      claims: [{ text: 'Sermon', evidenceIds: ['seg-1'] }],
      scriptureFactIds: ['fact-1'],
      songFactIds: []
    })
    expect(ok.ok).toBe(true)

    const invented = validateNoteSermonConsolidateProposal(input, {
      schemaVersion: NOTE_SERMON_CONSOLIDATE_SCHEMA_VERSION,
      sourceHash: 'hash-2',
      taskVersion: NOTE_SERMON_CONSOLIDATE_TASK_VERSION,
      claims: [{ text: 'Sermon', evidenceIds: ['seg-1'] }],
      scriptureFactIds: ['made-up'],
      songFactIds: []
    })
    expect(invented.ok).toBe(false)
    expect(invented.errors.some((e) => /Invented scripture\/song/i.test(e))).toBe(true)
  })

  it('rejects unknown child sections and invented facts in service organize', () => {
    const input = {
      sermonSectionId: 'sermon-1',
      chunkSectionIds: ['chunk-1'],
      allowlistedEvidenceIds: ['seg-1'],
      knownFactOccurrenceIds: ['fact-1'],
      sourceHash: 'hash-3'
    }
    const ok = validateNoteServiceOrganizeProposal(input, {
      schemaVersion: NOTE_SERVICE_ORGANIZE_SCHEMA_VERSION,
      sourceHash: 'hash-3',
      taskVersion: NOTE_SERVICE_ORGANIZE_TASK_VERSION,
      claims: [{ text: 'Service', evidenceIds: ['seg-1'] }],
      orderedChildSectionIds: ['sermon-1', 'chunk-1'],
      scriptureFactIds: ['fact-1'],
      songFactIds: []
    })
    expect(ok.ok).toBe(true)

    const badChild = validateNoteServiceOrganizeProposal(input, {
      schemaVersion: NOTE_SERVICE_ORGANIZE_SCHEMA_VERSION,
      sourceHash: 'hash-3',
      taskVersion: NOTE_SERVICE_ORGANIZE_TASK_VERSION,
      claims: [{ text: 'Service', evidenceIds: ['seg-1'] }],
      orderedChildSectionIds: ['unknown-section'],
      scriptureFactIds: [],
      songFactIds: []
    })
    expect(badChild.ok).toBe(false)
  })

  it('rejects forbidden action fields', () => {
    const result = validateNoteChunkDraftProposal(
      {
        packs: [{ packId: 'p', allowlistedEvidenceIds: ['e'], tipSnippets: [] }],
        sourceHash: 'h'
      },
      {
        schemaVersion: NOTE_CHUNK_DRAFT_SCHEMA_VERSION,
        sourceHash: 'h',
        taskVersion: NOTE_CHUNK_DRAFT_TASK_VERSION,
        claims: [],
        applyToLive: true
      }
    )
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => /Forbidden/i.test(e))).toBe(true)
  })
})
