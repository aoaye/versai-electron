import {
  createDocumentPreviewSource,
  createScripturePreviewSource,
  createTransientPreviewSource,
  normalizePresentationPreviewSource
} from '../../src/shared/presentationSource'

describe('presentationSource', () => {
  it('creates transient preview sources with revision metadata', () => {
    const source = createTransientPreviewSource('song-1', 'Amazing Grace', '1700000000')
    expect(source.kind).toBe('transient')
    expect(source.sourceId).toBe('song-1')
    expect(source.title).toBe('Amazing Grace')
    expect(source.sourceRevision).toBe('1700000000')
    expect(typeof source.capturedAt).toBe('number')
  })

  it('creates document preview sources', () => {
    const source = createDocumentPreviewSource({
      sessionId: 'sess-1',
      title: 'Deck',
      kind: 'slide-deck',
      resourceId: 'deck-1',
      sourceRevision: '99'
    })
    expect(source.kind).toBe('document')
    expect(source.documentKind).toBe('slide-deck')
    expect(source.resourceId).toBe('deck-1')
  })

  it('normalizes valid preview sources', () => {
    const raw = createScripturePreviewSource('ref-1', 'John 3:16', 'a:b')
    const normalized = normalizePresentationPreviewSource(raw)
    expect(normalized).toEqual(raw)
  })

  it('rejects invalid preview source shapes', () => {
    expect(normalizePresentationPreviewSource(null)).toBeNull()
    expect(normalizePresentationPreviewSource({ kind: 'invalid' })).toBeNull()
    expect(
      normalizePresentationPreviewSource({
        kind: 'document',
        sourceId: 'x',
        title: 'T',
        sourceRevision: '1',
        capturedAt: 1,
        documentKind: 'invalid'
      })
    ).toBeNull()
  })
})
