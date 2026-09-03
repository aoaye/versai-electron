import {
  previewDownstreamStale,
  ANALYSIS_DOMAINS
} from '../../../../src/shared/serviceUnderstanding/review/previewDownstreamStale'

describe('previewDownstreamStale (VRS-226)', () => {
  it('maps timeline to plan, topics, facts, and notes', () => {
    const preview = previewDownstreamStale('timeline')
    expect(preview.staleDomains).toEqual(['planAlignment', 'topics', 'facts', 'notes'])
    expect(preview.requireExplicitNoteRegen).toBe(false)
  })

  it('maps topics to facts and notes', () => {
    expect(previewDownstreamStale('topics').staleDomains).toEqual(['facts', 'notes'])
  })

  it('maps facts to notes only', () => {
    expect(previewDownstreamStale('facts').staleDomains).toEqual(['notes'])
  })

  it('plan alignment and notes have no downstream domains', () => {
    expect(previewDownstreamStale('planAlignment').staleDomains).toEqual([])
    expect(previewDownstreamStale('notes').staleDomains).toEqual([])
  })

  it('requires explicit note regen when accepted notes would be affected', () => {
    const preview = previewDownstreamStale('timeline', { hasAcceptedNotes: true })
    expect(preview.acceptedNotesAtRisk).toBe(true)
    expect(preview.requireExplicitNoteRegen).toBe(true)
    expect(preview.warnings.some((w) => /Accepted reviewed notes/i.test(w))).toBe(true)
  })

  it('requires explicit note regen when manual locked blocks would be affected', () => {
    const preview = previewDownstreamStale('facts', { hasManualLockedBlocks: true })
    expect(preview.manualLockedBlocksAtRisk).toBe(true)
    expect(preview.requireExplicitNoteRegen).toBe(true)
  })

  it('does not flag note preservation for note-scoped regen without protected content', () => {
    const preview = previewDownstreamStale('notes', { hasAcceptedNotes: false })
    expect(preview.requireExplicitNoteRegen).toBe(false)
  })

  it('covers every analysis domain', () => {
    for (const domain of ANALYSIS_DOMAINS) {
      expect(previewDownstreamStale(domain).scope).toBe(domain)
    }
  })
})
