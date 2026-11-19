import { createHash } from 'node:crypto'
import { normalizeVerseText, toSearchText } from '../../shared/textNormalization'
import { l2Normalize, truncateMrl } from '../../shared/retrieval/quantize'
import type { EmbeddingRole } from '../../shared/retrieval/types'

export interface EmbeddingEngine {
  readonly id: string
  readonly nativeDimension: number
  readonly crossLingual: boolean
  /**
   * When true, `embed` applies role prefixes and callers must pass bare text.
   * Hash / harness engines leave this false so the harness can own prefixes.
   */
  readonly appliesPrefixes?: boolean
  embed(texts: readonly string[], role: EmbeddingRole): Promise<Float32Array[]>
  dispose?: () => Promise<void> | void
}

export interface HashEmbeddingEngineOptions {
  dimension?: number
}

/**
 * Deterministic bag-of-token hashing. Used by CI smoke tests and as a fallback when
 * no ONNX model is installed. Not a candidate for the production shortlist.
 * Prefixes are applied by the harness, not here.
 */
export class HashEmbeddingEngine implements EmbeddingEngine {
  readonly id: string
  readonly nativeDimension: number
  readonly crossLingual = false

  constructor(options: HashEmbeddingEngineOptions = {}) {
    this.nativeDimension = options.dimension ?? 32
    this.id = `hash-${this.nativeDimension}`
  }

  embed(texts: readonly string[], role: EmbeddingRole): Promise<Float32Array[]> {
    void role
    return Promise.resolve(texts.map((text) => this.embedOne(text)))
  }

  private embedOne(text: string): Float32Array {
    const tokens = toSearchText(normalizeVerseText(text)).split(' ').filter(Boolean)
    const vector = new Float32Array(this.nativeDimension)
    for (const token of tokens) {
      const digest = createHash('sha256').update(token).digest()
      const binA = digest.readUInt32BE(0) % this.nativeDimension
      const binB = digest.readUInt32BE(4) % this.nativeDimension
      vector[binA] += 1
      vector[binB] += 0.5
    }
    return l2Normalize(vector)
  }
}

export function maybeTruncate(vector: Float32Array, dimension: number): Float32Array {
  if (dimension === vector.length) {
    return l2Normalize(vector)
  }
  return truncateMrl(vector, dimension)
}
