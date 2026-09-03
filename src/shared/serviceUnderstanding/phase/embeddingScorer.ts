/**
 * Optional phase embedding scoring injected from main / benchmark (VRS-127 EmbeddingEngine).
 * Shared code never imports Transformers.js or main engines (VRS-165 lyric semantic precedent).
 */

export interface PhaseEmbeddingScorer {
  /** Cosine-like score in [0,1] or null if unavailable. */
  score(transcriptText: string, phaseLabel: string): number | null
}

/** No-op scorer used when embedding evidence is disabled or unavailable. */
export const disabledPhaseEmbeddingScorer: PhaseEmbeddingScorer = {
  score(): null {
    return null
  }
}

/** Normalize map keys for stable lookup across transcript text and phase labels. */
export function normalizePhaseEmbeddingKey(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ')
}

/**
 * Cosine similarity mapped into [0,1]. Returns null when either vector is empty,
 * dimensions mismatch, or a vector has zero magnitude.
 */
export function cosineSimilarity01(a: Float32Array, b: Float32Array): number | null {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return null
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i += 1) {
    const av = a[i] ?? 0
    const bv = b[i] ?? 0
    dot += av * bv
    normA += av * av
    normB += bv * bv
  }
  if (normA === 0 || normB === 0) return null
  const cos = dot / (Math.sqrt(normA) * Math.sqrt(normB))
  // Clamp to [0,1]: negative alignment is treated as no support for the phase.
  return Math.min(1, Math.max(0, cos))
}

/**
 * Deterministic fixture scorer: looks up precomputed vectors by normalized transcript
 * text and/or phase label keys. Used in unit tests and harness stubs — not live ML.
 */
export function createFixedVectorPhaseEmbeddingScorer(
  vectors: ReadonlyMap<string, Float32Array>
): PhaseEmbeddingScorer {
  const byKey = new Map<string, Float32Array>()
  for (const [key, vector] of vectors) {
    byKey.set(normalizePhaseEmbeddingKey(key), vector)
  }

  return {
    score(transcriptText: string, phaseLabel: string): number | null {
      if (!transcriptText.trim() || !phaseLabel.trim()) return null
      const transcriptVector = byKey.get(normalizePhaseEmbeddingKey(transcriptText))
      const phaseVector = byKey.get(normalizePhaseEmbeddingKey(phaseLabel))
      if (!transcriptVector || !phaseVector) return null
      return cosineSimilarity01(transcriptVector, phaseVector)
    }
  }
}
