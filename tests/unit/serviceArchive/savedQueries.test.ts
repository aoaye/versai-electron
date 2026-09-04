/**
 * VRS-272 — saved query shared contracts.
 */

import {
  ARCHIVE_SEARCH_MAX_QUERY_LEN,
  reopenSavedArchiveQueryPayload,
  SAVED_QUERY_SCHEMA_VERSION,
  savedArchiveQueriesEqual,
  savedArchiveQueryPayloadSchema,
  type ArchiveSearchQueryInputs
} from '../../../src/shared/serviceArchive'

function payload(
  overrides?: Partial<{
    schemaVersion: unknown
    name: string
    text: string
    filters: unknown
  }>
): Record<string, unknown> {
  return {
    schemaVersion: SAVED_QUERY_SCHEMA_VERSION,
    name: 'Weekly sermons',
    text: 'grace',
    filters: { sourceKeys: ['transcript', 'notes'], dateFrom: '2026-01-01T00:00:00.000Z' },
    ...overrides
  }
}

describe('savedArchiveQueryPayloadSchema (VRS-272)', () => {
  it('accepts a well-formed payload', () => {
    const parsed = savedArchiveQueryPayloadSchema.safeParse(payload())
    expect(parsed.success).toBe(true)
  })

  it('rejects unknown fields (strict)', () => {
    const parsed = savedArchiveQueryPayloadSchema.safeParse({ ...payload(), rogue: true })
    expect(parsed.success).toBe(false)
  })

  it('rejects overly long query text', () => {
    const long = 'x'.repeat(ARCHIVE_SEARCH_MAX_QUERY_LEN + 1)
    const parsed = savedArchiveQueryPayloadSchema.safeParse(payload({ text: long }))
    expect(parsed.success).toBe(false)
  })
})

describe('reopenSavedArchiveQueryPayload (VRS-272)', () => {
  it('round-trips text + filters into typed inputs', () => {
    const result = reopenSavedArchiveQueryPayload(payload())
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('expected ok')
    const inputs: ArchiveSearchQueryInputs = result.value
    expect(inputs.text).toBe('grace')
    expect(inputs.filters.sourceKeys).toEqual(['transcript', 'notes'])
    expect(inputs.filters.dateFrom).toBe('2026-01-01T00:00:00.000Z')
  })

  it('reports incompatible schema versions explicitly (no silent truncation)', () => {
    const result = reopenSavedArchiveQueryPayload(payload({ schemaVersion: 99 }))
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('expected error')
    expect(result.code).toBe('incompatible_version')
    expect(result.schemaVersion).toBe(99)
    expect(result.message).toMatch(/schemaVersion 99/)
  })

  it('reports invalid shape when required fields are missing', () => {
    const result = reopenSavedArchiveQueryPayload(payload({ name: '' }))
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('expected error')
    expect(result.code).toBe('invalid_shape')
  })

  it('rejects non-object payloads', () => {
    expect(reopenSavedArchiveQueryPayload(null).ok).toBe(false)
    expect(reopenSavedArchiveQueryPayload('nope').ok).toBe(false)
    expect(reopenSavedArchiveQueryPayload([1, 2, 3]).ok).toBe(false)
  })
})

describe('savedArchiveQueriesEqual (VRS-272)', () => {
  it('treats deterministic equal inputs as equal even when array order differs', () => {
    const a: ArchiveSearchQueryInputs = {
      text: 'grace',
      filters: { sourceKeys: ['notes', 'transcript'], dateFrom: '2026-01-01T00:00:00.000Z' }
    }
    const b: ArchiveSearchQueryInputs = {
      text: 'grace',
      filters: { sourceKeys: ['transcript', 'notes'], dateFrom: '2026-01-01T00:00:00.000Z' }
    }
    expect(savedArchiveQueriesEqual(a, b)).toBe(true)
  })

  it('distinguishes different query text', () => {
    const a: ArchiveSearchQueryInputs = { text: 'grace', filters: {} }
    const b: ArchiveSearchQueryInputs = { text: 'peace', filters: {} }
    expect(savedArchiveQueriesEqual(a, b)).toBe(false)
  })
})
