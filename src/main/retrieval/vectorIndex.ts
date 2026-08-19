import {
  exactCosineTopK,
  type ExactSearchIndex,
  type VectorRow
} from '../../shared/retrieval/exactSearch'
import { l2Normalize, quantizeInt8 } from '../../shared/retrieval/quantize'
import type { IndexKey } from '../../shared/retrieval/types'
import { sha256Buffer } from './artifactInstall'
import {
  VECTOR_ARTIFACT_HEADER_BYTES,
  buildInt8ArtifactBytes,
  validateVectorArtifactBuffer
} from './vectorArtifactFormat'

export interface VectorIndexHit {
  canonicalTextId: string
  rowOffset: number
  score: number
}

export interface VectorIndex {
  readonly indexKey: IndexKey
  upsert(ids: readonly string[], vectors: Float32Array[] | Int8Array[]): void
  search(queryVector: Float32Array | Int8Array, k: number): VectorIndexHit[]
  deleteModel(): void
  /** Seal builder state into a contiguous artifact buffer (int8). */
  seal(): { bytes: Buffer; ids: string[]; sha256: string }
  isSealed(): boolean
  getResidentBytes(): number
  unload(): void
}

export interface SealedIndexLoadOptions {
  indexKey: IndexKey
  buffer: Buffer
  sha256: string
  expectedSha256?: string
  canonicalTextIds: readonly string[]
}

/**
 * In-memory int8 VectorIndex. Builder mode accumulates rows until `seal()`.
 * Load mode wraps a validated artifact Buffer with a zero-copy Int8Array view.
 * Search returns canonical_text_id hits (no verse collapse — that is VRS-131).
 */
export class InMemoryVectorIndex implements VectorIndex {
  readonly indexKey: IndexKey
  private sealed = false
  private buffer: Buffer | null = null
  private matrix: Int8Array | null = null
  private ids: string[] = []
  private builderRows: Int8Array[] = []
  private builderIds: string[] = []
  private exactIndex: ExactSearchIndex | null = null
  private offsetById = new Map<string, number>()

  constructor(indexKey: IndexKey) {
    if (indexKey.quantization !== 'int8') {
      throw new Error('InMemoryVectorIndex only supports int8')
    }
    if (indexKey.pivotId !== 'WEB') {
      throw new Error(`InMemoryVectorIndex pivot must be WEB, got ${indexKey.pivotId}`)
    }
    this.indexKey = indexKey
  }

  static loadSealed(options: SealedIndexLoadOptions): InMemoryVectorIndex {
    const validated = validateVectorArtifactBuffer(options.buffer, {
      indexKey: options.indexKey,
      expectedSha256: options.expectedSha256,
      sha256: options.sha256
    })
    if (options.canonicalTextIds.length !== validated.header.rowCount) {
      throw new Error(
        `Entry count ${options.canonicalTextIds.length} != rowCount ${validated.header.rowCount}`
      )
    }
    const index = new InMemoryVectorIndex(options.indexKey)
    index.sealed = true
    index.buffer = validated.buffer
    index.matrix = validated.matrix
    index.ids = [...options.canonicalTextIds]
    index.rebuildSearchCaches()
    return index
  }

  upsert(ids: readonly string[], vectors: Float32Array[] | Int8Array[]): void {
    if (this.sealed) {
      throw new Error('Cannot upsert into a sealed VectorIndex')
    }
    if (ids.length !== vectors.length) {
      throw new Error(`upsert id/vector length mismatch: ${ids.length} vs ${vectors.length}`)
    }
    const dim = this.indexKey.dimension
    for (let i = 0; i < ids.length; i += 1) {
      const id = ids[i]
      const vector = vectors[i]
      if (!id || !vector) {
        throw new Error('upsert received empty id or vector')
      }
      let int8: Int8Array
      if (vector instanceof Int8Array) {
        if (vector.length !== dim) {
          throw new Error(`Vector dimension ${vector.length} != ${dim}`)
        }
        int8 = vector
      } else {
        if (vector.length < dim) {
          throw new Error(`Float vector length ${vector.length} < ${dim}`)
        }
        const truncated = vector.length === dim ? vector : (vector.subarray(0, dim) as Float32Array)
        int8 = quantizeInt8(l2Normalize(truncated))
      }
      this.builderIds.push(id)
      this.builderRows.push(Int8Array.from(int8))
    }
  }

  seal(): { bytes: Buffer; ids: string[]; sha256: string } {
    if (this.sealed) {
      if (!this.buffer) throw new Error('Sealed index missing buffer')
      return {
        bytes: this.buffer,
        ids: [...this.ids],
        sha256: sha256Buffer(this.buffer)
      }
    }
    const { bytes } = buildInt8ArtifactBytes(this.builderRows, this.indexKey.dimension)
    const sha256 = sha256Buffer(bytes)
    const validated = validateVectorArtifactBuffer(bytes, {
      indexKey: this.indexKey,
      sha256
    })
    this.sealed = true
    this.buffer = validated.buffer
    this.matrix = validated.matrix
    this.ids = [...this.builderIds]
    this.builderRows = []
    this.builderIds = []
    this.rebuildSearchCaches()
    return { bytes: this.buffer, ids: [...this.ids], sha256 }
  }

  isSealed(): boolean {
    return this.sealed
  }

  search(queryVector: Float32Array | Int8Array, k: number): VectorIndexHit[] {
    if (!this.sealed || !this.matrix || !this.exactIndex) {
      throw new Error('VectorIndex is not sealed/loaded')
    }
    const dim = this.indexKey.dimension
    let query: Int8Array
    if (queryVector instanceof Int8Array) {
      if (queryVector.length !== dim) {
        throw new Error(`Query dimension ${queryVector.length} != ${dim}`)
      }
      query = queryVector
    } else {
      if (queryVector.length < dim) {
        throw new Error(`Query dimension ${queryVector.length} < ${dim}`)
      }
      const truncated =
        queryVector.length === dim ? queryVector : (queryVector.subarray(0, dim) as Float32Array)
      query = quantizeInt8(l2Normalize(truncated))
    }

    const hits = exactCosineTopK(this.exactIndex, query, k)
    return hits.map((hit) => ({
      canonicalTextId: hit.chunkId,
      rowOffset: this.offsetById.get(hit.chunkId) ?? -1,
      score: hit.score
    }))
  }

  deleteModel(): void {
    this.unload()
    this.builderRows = []
    this.builderIds = []
    this.ids = []
    this.sealed = false
    this.exactIndex = null
    this.offsetById.clear()
  }

  unload(): void {
    this.buffer = null
    this.matrix = null
    this.exactIndex = null
    this.offsetById.clear()
  }

  getResidentBytes(): number {
    return this.buffer?.byteLength ?? 0
  }

  getCanonicalTextIds(): readonly string[] {
    return this.ids
  }

  getMatrixByteOffset(): number {
    return VECTOR_ARTIFACT_HEADER_BYTES
  }

  private rebuildSearchCaches(): void {
    if (!this.matrix) {
      throw new Error('Cannot rebuild search caches without a matrix')
    }
    const rows: VectorRow[] = this.ids.map((canonicalTextId) => ({
      chunkId: canonicalTextId,
      canonicalVerseId: canonicalTextId
    }))
    this.exactIndex = {
      dimension: this.indexKey.dimension,
      rows,
      int8: this.matrix
    }
    this.offsetById = new Map(this.ids.map((id, offset) => [id, offset]))
  }
}
