import { createHash } from 'node:crypto'
import {
  DEFAULT_CHUNK_PROFILE_VERSION,
  DESIGNATED_PIVOT_ID,
  PROTESTANT_FULL_VERSE_COUNT,
  VECTOR_ARTIFACT_FORMAT_VERSION,
  type ModelManifest,
  type ModelTier,
  type VectorArtifactDescriptor
} from '../../shared/retrieval/types'

const INT8_BYTES_PER_DIM = 1

/**
 * Deterministic provisional provenance digest (not an all-zero placeholder).
 * Production CDN matrices must replace these with measured content hashes before packaging.
 */
export function provisionalArtifactSha256(modelId: string, dimension: number): string {
  return createHash('sha256')
    .update(`versai-retrieval-provisional:v1:${modelId}:${DESIGNATED_PIVOT_ID}:${dimension}:int8`)
    .digest('hex')
}

function webInt8Artifact(
  modelId: string,
  dimension: number,
  rawSha256: string,
  downloadUrl: string
): VectorArtifactDescriptor {
  return {
    indexKey: {
      modelId,
      pivotId: DESIGNATED_PIVOT_ID,
      dimension,
      quantization: 'int8',
      chunkProfileVersion: DEFAULT_CHUNK_PROFILE_VERSION,
      formatVersion: VECTOR_ARTIFACT_FORMAT_VERSION
    },
    rawByteCount: PROTESTANT_FULL_VERSE_COUNT * dimension * INT8_BYTES_PER_DIM,
    rawSha256,
    downloadUrl,
    transportEncoding: 'none'
  }
}

/**
 * VRS-469 benchmark-verified 2-tier shortlist (Colab shootout, 2026-12-26):
 *   - Standard (Built-in): `balanced-arctic-embed-s` (Apache-2.0, 384d, ~44 MB total)
 *   - Accurate & Multilingual (Optional): `accurate-embeddinggemma-300m` (512d MRL, ~347 MB pinned)
 *
 * Legacy entries (`fast-minilm-l6-v2`, `balanced-bge-small-en`) were dropped in favor of
 * `balanced-arctic-embed-s` (+5.0% overall R@3, +17.5% conceptual R@3 at identical size & speed).
 */
export const RETRIEVAL_MODEL_MANIFESTS: readonly ModelManifest[] = [
  {
    id: 'balanced-arctic-embed-s',
    tier: 'balanced',
    displayName: 'Standard (Arctic Embed S)',
    hfModelId: 'Snowflake/snowflake-arctic-embed-s',
    languages: ['en'],
    nativeDimension: 384,
    embeddingDimension: 384,
    quantization: 'int8',
    documentPrefix: 'bge-query',
    queryPrefix: 'bge-query',
    crossLingual: false,
    vectorArtifacts: [
      {
        ...webInt8Artifact(
          'balanced-arctic-embed-s',
          384,
          'f7559d90bb404e12701156e48ec55d04d66ff5fdb6d5d337e70cd3dd4c180b55',
          'https://huggingface.co/Snowflake/snowflake-arctic-embed-s/resolve/main/onnx/model_quantized.onnx'
        ),
        rawByteCount: 11943232
      }
    ]
  },
  {
    id: 'accurate-embeddinggemma-300m',
    tier: 'accurate',
    displayName: 'Accurate & Multilingual (EmbeddingGemma 300M)',
    hfModelId: 'onnx-community/embeddinggemma-300m-ONNX',
    languages: ['en', 'multilingual'],
    nativeDimension: 768,
    embeddingDimension: 512,
    quantization: 'int8',
    documentPrefix: 'gemma-retrieval',
    queryPrefix: 'gemma-retrieval',
    crossLingual: true,
    mrlTruncateTo: 512,
    vectorArtifacts: [
      {
        ...webInt8Artifact(
          'accurate-embeddinggemma-300m',
          512,
          '03ab62cbfa1cefc012f31054c218a91990c5fe1da382d4360ec6905af77178c2',
          'https://huggingface.co/onnx-community/embeddinggemma-300m-ONNX/resolve/main/onnx/model_quantized.onnx'
        ),
        rawByteCount: 15924288
      }
    ]
  }
]

export function getModelManifest(modelId: string): ModelManifest | undefined {
  return RETRIEVAL_MODEL_MANIFESTS.find((manifest) => manifest.id === modelId)
}

export function getManifestByTier(tier: ModelTier): ModelManifest | undefined {
  return RETRIEVAL_MODEL_MANIFESTS.find((manifest) => manifest.tier === tier)
}

export function validateManifest(manifest: ModelManifest): void {
  if (!manifest.id.trim()) {
    throw new Error('ModelManifest.id is required')
  }
  if (manifest.embeddingDimension <= 0 || manifest.nativeDimension <= 0) {
    throw new Error(`Invalid dimensions for model ${manifest.id}`)
  }
  if (
    manifest.mrlTruncateTo !== undefined &&
    manifest.mrlTruncateTo !== manifest.embeddingDimension
  ) {
    throw new Error(
      `mrlTruncateTo (${manifest.mrlTruncateTo}) must equal embeddingDimension (${manifest.embeddingDimension}) for ${manifest.id}`
    )
  }
  for (const artifact of manifest.vectorArtifacts) {
    if (artifact.indexKey.modelId !== manifest.id) {
      throw new Error(`Artifact modelId mismatch for ${manifest.id}`)
    }
    if (artifact.rawByteCount <= 0) {
      throw new Error(`Artifact rawByteCount must be positive for ${manifest.id}`)
    }
    if (!/^[a-fA-F0-9]{64}$/.test(artifact.rawSha256)) {
      throw new Error(`Artifact rawSha256 must be 64 hex chars for ${manifest.id}`)
    }
    if (/^0{64}$/.test(artifact.rawSha256)) {
      throw new Error(`Artifact rawSha256 must not be all zeros for ${manifest.id}`)
    }
    if (!artifact.downloadUrl.trim()) {
      throw new Error(`Artifact downloadUrl is required for ${manifest.id}`)
    }
  }
}

for (const manifest of RETRIEVAL_MODEL_MANIFESTS) {
  validateManifest(manifest)
}
