/**
 * Cross-service archive indexing / retrieval profile selection (VRS-268).
 *
 * Consumed by VRS-269 (ingestion) and VRS-270 (ArchiveSearchService).
 * Benchmark evidence lives under scripts/archive-retrieval-benchmark/.
 */

export const ARCHIVE_RETRIEVAL_PROFILE_VERSION = 'v1.0.0' as const

export const ARCHIVE_RETRIEVAL_PROFILE_IDS = [
  'fts_lexical',
  'exact_bounded_matrix',
  'sqlite_vector',
  'sidecar_ann'
] as const

export type ArchiveRetrievalProfileId = (typeof ARCHIVE_RETRIEVAL_PROFILE_IDS)[number]

export type ArchiveRetrievalGateDecision = 'PASS' | 'BLOCKED' | 'DEFER' | 'UNAVAILABLE'

export type ArchiveCorpusSizeClass = 'small' | 'medium' | 'large'

export type ArchiveRetrievalSurface = 'archive_workspace' | 'renderer' | 'live'

/**
 * Persistence contract: canonical embedding rows remain rebuildable from
 * text + model hashes. Sidecar / accelerator indexes are disposable.
 */
export interface ArchiveVectorPersistencePolicy {
  /** Vectors are derived; text + modelId + contentHash can rebuild them. */
  vectorsRebuildableFromTextAndModelHashes: true
  /** Opaque ID-only stores without rebuildable source vectors are forbidden. */
  forbidOpaqueIdOnlyVectorStore: true
  /** Accelerator indexes (ANN / sqlite-vec sidecar) may be deleted and rebuilt. */
  acceleratorDisposable: true
  /** Required metadata on any accelerator artifact. */
  acceleratorMetadataFields: readonly [
    'generation',
    'checksum',
    'modelId',
    'dimension',
    'quantization',
    'builtAt'
  ]
  /** Preferred quantization for bounded in-memory matrix (matches scripture retrieval). */
  defaultQuantization: 'int8'
  /** Embedding dimension pin for the selected exact-matrix profile (hash CI uses 32). */
  defaultDimension: number
  /** Model id pin — production model selected later; harness uses hash for CI. */
  modelIdPin: string
}

export interface ArchiveRetrievalAllocationPolicy {
  /**
   * Forbidden: loading an unbounded whole-archive vector matrix on the
   * renderer or Live critical path.
   */
  forbidUnboundedWholeArchiveOnRendererOrLive: true
  /** Exact matrix may load only a bounded contiguous numeric matrix in main. */
  exactMatrixAllowedSurfaces: readonly ['archive_workspace']
  /** Max rows for the bounded exact matrix profile (synthetic medium ceiling). */
  exactMatrixMaxRows: number
  /** Lexical / structured search remains available when semantic is UNAVAILABLE. */
  lexicalFallbackWhenSemanticUnavailable: true
}

export interface ArchiveRetrievalProfileDecision {
  profileId: ArchiveRetrievalProfileId
  decision: ArchiveRetrievalGateDecision
  /** Archive size classes this profile is approved for (empty when BLOCKED/DEFER). */
  approvedCorpusSizes: readonly ArchiveCorpusSizeClass[]
  rationale: string
  /** Exact dependency / runtime pins when known. */
  runtimePins: {
    engine: string
    licence: string
    packagingRisk: 'none' | 'native_addon' | 'unknown'
  }
}

export interface ArchiveRetrievalSelectedProfile {
  version: typeof ARCHIVE_RETRIEVAL_PROFILE_VERSION
  sourceTicket: 'VRS-268'
  evidenceDesignation: 'synthetic-regression-only'
  updatedAt: string
  /** Default stack for small/medium archives. */
  defaultSmallMedium: readonly ['fts_lexical', 'exact_bounded_matrix']
  /** When semantic path is UNAVAILABLE / BLOCKED. */
  semanticUnavailableFallback: 'fts_lexical'
  persistence: ArchiveVectorPersistencePolicy
  allocation: ArchiveRetrievalAllocationPolicy
  profiles: readonly ArchiveRetrievalProfileDecision[]
}

export const ARCHIVE_VECTOR_PERSISTENCE_POLICY: ArchiveVectorPersistencePolicy = {
  vectorsRebuildableFromTextAndModelHashes: true,
  forbidOpaqueIdOnlyVectorStore: true,
  acceleratorDisposable: true,
  acceleratorMetadataFields: [
    'generation',
    'checksum',
    'modelId',
    'dimension',
    'quantization',
    'builtAt'
  ],
  defaultQuantization: 'int8',
  defaultDimension: 32,
  modelIdPin: 'hash-32'
}

export const ARCHIVE_RETRIEVAL_ALLOCATION_POLICY: ArchiveRetrievalAllocationPolicy = {
  forbidUnboundedWholeArchiveOnRendererOrLive: true,
  exactMatrixAllowedSurfaces: ['archive_workspace'],
  exactMatrixMaxRows: 5_000,
  lexicalFallbackWhenSemanticUnavailable: true
}

/**
 * Selected profile freeze from VRS-268 synthetic harness + packaging honesty.
 * Packaged OS / large-archive / ANN soak remain DEFER — never fabricate PASS.
 */
export const ARCHIVE_RETRIEVAL_SELECTED_PROFILE: ArchiveRetrievalSelectedProfile = {
  version: ARCHIVE_RETRIEVAL_PROFILE_VERSION,
  sourceTicket: 'VRS-268',
  evidenceDesignation: 'synthetic-regression-only',
  updatedAt: '2026-09-04T00:00:00.000Z',
  defaultSmallMedium: ['fts_lexical', 'exact_bounded_matrix'],
  semanticUnavailableFallback: 'fts_lexical',
  persistence: ARCHIVE_VECTOR_PERSISTENCE_POLICY,
  allocation: ARCHIVE_RETRIEVAL_ALLOCATION_POLICY,
  profiles: [
    {
      profileId: 'fts_lexical',
      decision: 'PASS',
      approvedCorpusSizes: ['small', 'medium'],
      rationale:
        'SQLite FTS5 lexical search meets synthetic relevance floors on small/medium corpora with zero new native deps. Large archive soak DEFER.',
      runtimePins: {
        engine: 'better-sqlite3 FTS5',
        licence: 'MIT (better-sqlite3) / SQLite public domain',
        packagingRisk: 'none'
      }
    },
    {
      profileId: 'exact_bounded_matrix',
      decision: 'PASS',
      approvedCorpusSizes: ['small', 'medium'],
      rationale:
        'Bounded contiguous float32/int8 matrix + exactCosineTopK (shared/retrieval) meets synthetic recall floors. Cap exactMatrixMaxRows; never load whole archive on renderer/Live.',
      runtimePins: {
        engine: 'exactCosineTopK + HashEmbeddingEngine (CI) / production EmbeddingEngine later',
        licence: 'in-tree (VersAI)',
        packagingRisk: 'none'
      }
    },
    {
      profileId: 'sqlite_vector',
      decision: 'BLOCKED',
      approvedCorpusSizes: [],
      rationale:
        'No sqlite-vec (or equivalent) in the Electron app today. Adding a native vector extension would poison packaging until independently proven. Harness reports UNAVAILABLE.',
      runtimePins: {
        engine: 'sqlite-vec (not present)',
        licence: 'n/a',
        packagingRisk: 'native_addon'
      }
    },
    {
      profileId: 'sidecar_ann',
      decision: 'DEFER',
      approvedCorpusSizes: [],
      rationale:
        'Bounded sidecar ANN is not justified for small/medium archives where exact matrix PASSes. Packaging soak and large-archive evidence required before selecting any ANN dependency.',
      runtimePins: {
        engine: 'none selected',
        licence: 'n/a',
        packagingRisk: 'unknown'
      }
    }
  ]
}

export function profileDecision(
  profileId: ArchiveRetrievalProfileId
): ArchiveRetrievalProfileDecision {
  const found = ARCHIVE_RETRIEVAL_SELECTED_PROFILE.profiles.find((p) => p.profileId === profileId)
  if (!found) {
    throw new Error(`Unknown archive retrieval profile: ${profileId}`)
  }
  return found
}

export function isProfileApprovedForCorpus(
  profileId: ArchiveRetrievalProfileId,
  size: ArchiveCorpusSizeClass
): boolean {
  const decision = profileDecision(profileId)
  return decision.decision === 'PASS' && decision.approvedCorpusSizes.includes(size)
}

export function assertSurfaceAllowsExactMatrix(surface: ArchiveRetrievalSurface): void {
  if (surface === 'renderer' || surface === 'live') {
    throw new Error(
      `exact_bounded_matrix is forbidden on surface "${surface}" (VRS-268 allocation policy)`
    )
  }
}
