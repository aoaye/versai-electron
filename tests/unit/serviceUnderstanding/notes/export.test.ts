import {
  draftServiceNotes,
  exportNotesJson,
  exportNotesMarkdown,
  mergeNotesPolicy
} from '../../../../src/shared/serviceUnderstanding/notes'

describe('note export (VRS-225)', () => {
  it('exports markdown and json with evidence references and no upload fields', () => {
    const doc = draftServiceNotes({
      serviceRunId: 'run-1',
      packs: [
        {
          id: 'pack-1',
          level: 'CHUNK',
          startServiceUs: 0,
          endServiceUs: 5_000_000,
          phase: 'SERMON',
          allowlistedEvidenceIds: ['seg-1', 'fact-1'],
          tipSnippets: [
            {
              segmentId: 'seg-1',
              text: 'Grace is enough.',
              startServiceUs: 1_000_000,
              endServiceUs: 2_000_000
            }
          ],
          topicOccurrenceIds: [],
          factOccurrenceIds: ['fact-1']
        }
      ],
      facts: [
        {
          id: 'fact-1',
          kind: 'DISPLAYED_SCRIPTURE',
          status: 'CONFIRMED',
          startServiceUs: 1_000_000,
          endServiceUs: 2_000_000,
          payload: { label: 'John 3:16' }
        }
      ],
      policy: mergeNotesPolicy()
    })

    const md = exportNotesMarkdown(doc)
    expect(md).toContain('Service notes (DRAFT)')
    expect(md).toContain('evidence:')
    expect(md).toContain('fact-1')
    expect(md).not.toMatch(/upload|sendEmail|publish/i)

    const json = exportNotesJson(doc)
    const parsed = JSON.parse(json) as typeof doc
    expect(parsed.id).toBe(doc.id)
    expect(parsed.sections.length).toBe(doc.sections.length)
    expect(json).not.toMatch(/"upload"|"sendEmail"|"publish"/)
  })
})
