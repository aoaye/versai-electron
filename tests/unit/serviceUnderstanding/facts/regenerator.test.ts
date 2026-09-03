import {
  reapplyFactOverrides,
  type FactOccurrence,
  type FactOverride
} from '../../../../src/shared/serviceUnderstanding/facts'

function baseOccurrence(overrides?: Partial<FactOccurrence>): FactOccurrence {
  return {
    id: 'occ-1',
    sequence: 1,
    kind: 'ACTION_ITEM',
    status: 'PROPOSED',
    source: 'INTERPRETED',
    startServiceUs: 1_000_000,
    endServiceUs: 2_000_000,
    confidence: 0.6,
    payload: {
      label: 'We will follow up',
      resourceId: null,
      canonicalIds: [],
      quoteText: null,
      notes: null
    },
    evidence: {
      segmentIds: ['t1'],
      charStart: 0,
      charEnd: 20,
      eventIds: []
    },
    configVersion: 'fact-extractor-v1',
    ...overrides
  }
}

describe('fact regenerator (VRS-224)', () => {
  it('applies confirm and dismiss overrides', () => {
    const proposed = baseOccurrence()
    const confirm: FactOverride = {
      id: 'ov-1',
      factVersionId: 'v1',
      kind: 'confirm',
      targetOccurrenceIds: ['occ-1'],
      createdAt: new Date()
    }
    const { occurrences: confirmed, conflicts: c1 } = reapplyFactOverrides([proposed], [confirm])
    expect(c1).toHaveLength(0)
    expect(confirmed[0]!.status).toBe('CONFIRMED')

    const dismiss: FactOverride = {
      id: 'ov-2',
      factVersionId: 'v1',
      kind: 'dismiss',
      targetOccurrenceIds: ['occ-1'],
      createdAt: new Date()
    }
    const { occurrences: dismissed, conflicts: c2 } = reapplyFactOverrides(confirmed, [dismiss])
    expect(c2).toHaveLength(0)
    expect(dismissed[0]!.status).toBe('DISMISSED')
  })

  it('allows edit_label on INTERPRETED but not DISPLAYED', () => {
    const interpreted = baseOccurrence({
      kind: 'EXACT_QUOTE',
      payload: { label: 'old', quoteText: 'old' }
    })
    const displayed = baseOccurrence({
      id: 'occ-d',
      kind: 'DISPLAYED_SCRIPTURE',
      status: 'CONFIRMED',
      source: 'FACTUAL',
      payload: { label: 'John 3:16', resourceId: 'scripture-1' }
    })

    const editInterpreted: FactOverride = {
      id: 'ov-e1',
      factVersionId: 'v1',
      kind: 'edit_label',
      targetOccurrenceIds: ['occ-1'],
      editLabel: 'refined label',
      createdAt: new Date()
    }
    const { occurrences: a, conflicts: ca } = reapplyFactOverrides([interpreted], [editInterpreted])
    expect(ca).toHaveLength(0)
    expect(a[0]!.payload.label).toBe('refined label')

    const editDisplayed: FactOverride = {
      id: 'ov-e2',
      factVersionId: 'v1',
      kind: 'edit_label',
      targetOccurrenceIds: ['occ-d'],
      editLabel: 'should fail',
      createdAt: new Date()
    }
    const { occurrences: b, conflicts: cb } = reapplyFactOverrides([displayed], [editDisplayed])
    expect(cb).toHaveLength(1)
    expect(cb[0]!.kind).toBe('invalid_edit_label')
    expect(b[0]!.payload.label).toBe('John 3:16')
  })

  it('records stale conflicts for missing targets', () => {
    const override: FactOverride = {
      id: 'ov-stale',
      factVersionId: 'v1',
      kind: 'confirm',
      targetOccurrenceIds: ['missing-id'],
      createdAt: new Date()
    }
    const { occurrences, conflicts } = reapplyFactOverrides([baseOccurrence()], [override])
    expect(occurrences[0]!.status).toBe('PROPOSED')
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]!.kind).toBe('missing_occurrence')
  })
})
