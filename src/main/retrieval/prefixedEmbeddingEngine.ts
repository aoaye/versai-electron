import { applyEmbeddingPrefix } from '../../shared/retrieval/prefixes'
import type { EmbeddingRole, ModelManifest } from '../../shared/retrieval/types'
import { maybeTruncate, type EmbeddingEngine } from './embeddingEngine'

/**
 * Wraps a base engine so role prefixes and MRL truncation follow the manifest.
 * Used by ModelManager for both hash (tests) and Transformers.js (production) backends.
 */
export function createPrefixedEmbeddingEngine(
  manifest: ModelManifest,
  base: EmbeddingEngine
): EmbeddingEngine {
  const targetDimension = manifest.mrlTruncateTo ?? manifest.embeddingDimension
  return {
    id: manifest.id,
    nativeDimension: targetDimension,
    crossLingual: manifest.crossLingual,
    appliesPrefixes: true,
    async embed(texts: readonly string[], role: EmbeddingRole): Promise<Float32Array[]> {
      const convention = role === 'query' ? manifest.queryPrefix : manifest.documentPrefix
      const prefixed = texts.map((text) => applyEmbeddingPrefix(text, role, convention))
      const vectors = await base.embed(prefixed, role)
      return vectors.map((vector) => maybeTruncate(vector, targetDimension))
    }
  }
}
