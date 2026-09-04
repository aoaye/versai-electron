import {
  ARCHIVE_RETRIEVAL_ALLOCATION_POLICY,
  ARCHIVE_RETRIEVAL_PROFILE_VERSION,
  ARCHIVE_RETRIEVAL_SELECTED_PROFILE,
  ARCHIVE_VECTOR_PERSISTENCE_POLICY,
  assertSurfaceAllowsExactMatrix,
  isProfileApprovedForCorpus,
  profileDecision
} from '../../../src/shared/serviceArchive'

describe('archiveRetrievalProfile (VRS-268)', () => {
  it('freezes default small/medium stack as FTS + exact bounded matrix', () => {
    expect(ARCHIVE_RETRIEVAL_SELECTED_PROFILE.version).toBe(ARCHIVE_RETRIEVAL_PROFILE_VERSION)
    expect([...ARCHIVE_RETRIEVAL_SELECTED_PROFILE.defaultSmallMedium]).toEqual([
      'fts_lexical',
      'exact_bounded_matrix'
    ])
    expect(ARCHIVE_RETRIEVAL_SELECTED_PROFILE.semanticUnavailableFallback).toBe('fts_lexical')
  })

  it('PASSes FTS and exact matrix for small/medium; blocks sqlite-vec; defers ANN', () => {
    expect(profileDecision('fts_lexical').decision).toBe('PASS')
    expect(profileDecision('exact_bounded_matrix').decision).toBe('PASS')
    expect(profileDecision('sqlite_vector').decision).toBe('BLOCKED')
    expect(profileDecision('sidecar_ann').decision).toBe('DEFER')
    expect(isProfileApprovedForCorpus('fts_lexical', 'small')).toBe(true)
    expect(isProfileApprovedForCorpus('fts_lexical', 'large')).toBe(false)
    expect(isProfileApprovedForCorpus('sqlite_vector', 'small')).toBe(false)
  })

  it('records rebuildable vectors and disposable accelerator metadata fields', () => {
    expect(ARCHIVE_VECTOR_PERSISTENCE_POLICY.vectorsRebuildableFromTextAndModelHashes).toBe(true)
    expect(ARCHIVE_VECTOR_PERSISTENCE_POLICY.acceleratorDisposable).toBe(true)
    expect(ARCHIVE_VECTOR_PERSISTENCE_POLICY.acceleratorMetadataFields).toEqual([
      'generation',
      'checksum',
      'modelId',
      'dimension',
      'quantization',
      'builtAt'
    ])
    expect(ARCHIVE_RETRIEVAL_ALLOCATION_POLICY.forbidUnboundedWholeArchiveOnRendererOrLive).toBe(
      true
    )
    expect(ARCHIVE_RETRIEVAL_ALLOCATION_POLICY.lexicalFallbackWhenSemanticUnavailable).toBe(true)
  })

  it('forbids exact matrix on renderer and Live surfaces', () => {
    expect(() => assertSurfaceAllowsExactMatrix('archive_workspace')).not.toThrow()
    expect(() => assertSurfaceAllowsExactMatrix('renderer')).toThrow(/forbidden/)
    expect(() => assertSurfaceAllowsExactMatrix('live')).toThrow(/forbidden/)
  })
})
