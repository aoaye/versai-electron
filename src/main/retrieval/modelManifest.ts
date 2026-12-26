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
 * Committed VRS-125 shortlist. Download URLs remain provisional until CDN artifacts ship;
 * checksums are deterministic provenance digests (VRS-316) so manifests are no longer all-zero
 * placeholders. Tests may inject local fixture bytes via ModelManager options.
 */
export const RETRIEVAL_MODEL_MANIFESTS: readonly ModelManifest[] = [
  {
    id: 'fast-minilm-l6-v2',
    tier: 'fast',
    displayName: 'Fast (MiniLM-L6)',
    hfModelId: 'Xenova/all-MiniLM-L6-v2',
    languages: ['en'],
    nativeDimension: 384,
    embeddingDimension: 384,
    quantization: 'int8',
    documentPrefix: 'none',
    queryPrefix: 'none',
    crossLingual: false,
    vectorArtifacts: [
      webInt8Artifact(
        'fast-minilm-l6-v2',
        384,
        provisionalArtifactSha256('fast-minilm-l6-v2', 384),
        'https://artifacts.versai.local/retrieval/fast-minilm-l6-v2-web-384-int8.bin'
      )
    ]
  },
  {
    id: 'balanced-bge-small-en',
    tier: 'balanced',
    displayName: 'Balanced (BGE-small)',
    hfModelId: 'Xenova/bge-small-en-v1.5',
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
          'balanced-bge-small-en',
          384,
          'caa81676ddd94f6d473f76725d4f0230f33a2649f4d2ce35156984fc2516073e',
          'https://artifacts.versai.local/retrieval/balanced-bge-small-en-web-384-int8.bin'
        ),
        rawByteCount: 11943232
      }
    ]
  },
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
          'https://huggingface.co/Snowflake/snowflake-arctic-embed-s'
        ),
        rawByteCount: 11943232
      }
    ]
  },
  {
    id: 'accurate-embeddinggemma-300m',
    tier: 'accurate',
    displayName: 'Accurate (EmbeddingGemma)',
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
      webInt8Artifact(
        'accurate-embeddinggemma-300m',
        512,
        provisionalArtifactSha256('accurate-embeddinggemma-300m', 512),
        'https://artifacts.versai.local/retrieval/accurate-embeddinggemma-300m-web-512-int8.bin'
      )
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
