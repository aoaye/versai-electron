import { readFile, unlink } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import type { IndexKey } from '../../shared/retrieval/types'
import {
  DESIGNATED_PIVOT_ID,
  indexKeyFileStem,
  serializeIndexKey
} from '../../shared/retrieval/types'
import { sha256Buffer, writeAndInstallRawArtifact } from './artifactInstall'
import {
  activateEmbeddingIndexRow,
  commitReadyEmbeddingIndex,
  deleteEmbeddingIndexesForModel,
  findEmbeddingIndexByKey,
  getActiveEmbeddingIndex,
  listEmbeddingEntries,
  markEmbeddingIndexUnready,
  type EmbeddingIndexRecord
} from './indexStore'
import { InMemoryVectorIndex, type VectorIndex, type VectorIndexHit } from './vectorIndex'
import { VECTOR_DTYPE_INT8, validateVectorArtifactBuffer } from './vectorArtifactFormat'

export interface IndexServiceOptions {
  artifactsDir: string
  setIndexReady?: (modelId: string, ready: boolean) => Promise<void>
}

/**
 * Owns the single resident VectorIndex matrix and SQLite readiness/activation.
 */
export class IndexService {
  private readonly artifactsDir: string
  private readonly setIndexReady?: (modelId: string, ready: boolean) => Promise<void>
  private resident: InMemoryVectorIndex | null = null
  private residentRecord: EmbeddingIndexRecord | null = null

  constructor(options: IndexServiceOptions) {
    this.artifactsDir = options.artifactsDir
    this.setIndexReady = options.setIndexReady
  }

  getActive(): VectorIndex | null {
    return this.resident
  }

  getActiveRecord(): EmbeddingIndexRecord | null {
    return this.residentRecord
  }

  search(queryVector: Float32Array | Int8Array, k: number): VectorIndexHit[] {
    if (!this.resident) {
      throw new Error('No active vector index')
    }
    return this.resident.search(queryVector, k)
  }

  artifactPathFor(indexKey: IndexKey): string {
    return join(this.artifactsDir, `${indexKeyFileStem(indexKey)}.bin`)
  }

  /**
   * Import a precomputed or locally sealed artifact into SQLite and optionally activate it.
   * Metadata is committed ready only after the file validates; ModelManager indexReady
   * is set only after a successful activate (or when activate is skipped).
   */
  async importArtifact(options: {
    indexKey: IndexKey
    filePath: string
    canonicalTextIds: readonly string[]
    expectedSha256?: string
    activate?: boolean
  }): Promise<EmbeddingIndexRecord> {
    this.assertWebPivot(options.indexKey)
    this.assertPathContained(options.filePath)

    const buffer = await readFile(options.filePath)
    const sha256 = sha256Buffer(buffer)
    const validated = validateVectorArtifactBuffer(buffer, {
      indexKey: options.indexKey,
      expectedSha256: options.expectedSha256,
      sha256
    })

    if (options.canonicalTextIds.length !== validated.header.rowCount) {
      throw new Error(
        `canonicalTextIds length ${options.canonicalTextIds.length} != rowCount ${validated.header.rowCount}`
      )
    }

    const existing = findEmbeddingIndexByKey(options.indexKey)
    if (existing?.ready && existing.rawChecksum.toLowerCase() === sha256.toLowerCase()) {
      if (options.activate !== false) {
        await this.activate(options.indexKey)
      } else {
        await this.setIndexReady?.(options.indexKey.modelId, true)
      }
      return findEmbeddingIndexByKey(options.indexKey)!
    }

    // Single transaction replaces prior metadata only after validation succeeded.
    commitReadyEmbeddingIndex({
      indexKey: options.indexKey,
      artifactPath: options.filePath,
      rawChecksum: sha256,
      rowCount: validated.header.rowCount,
      dtype: validated.header.dtype,
      canonicalTextIds: options.canonicalTextIds
    })

    if (options.activate !== false) {
      await this.activate(options.indexKey)
    } else {
      await this.setIndexReady?.(options.indexKey.modelId, true)
    }
    return findEmbeddingIndexByKey(options.indexKey)!
  }

  /**
   * Seal a builder index to disk via staged checksum install, then import+activate.
   * On failure the prior active index remains queryable.
   */
  async sealAndInstall(options: {
    index: InMemoryVectorIndex
    destPath?: string
    activate?: boolean
  }): Promise<EmbeddingIndexRecord> {
    const prior = this.resident
    const priorRecord = this.residentRecord
    const indexKey = options.index.indexKey
    this.assertWebPivot(indexKey)

    const sealed = options.index.seal()
    const destPath = options.destPath ?? this.artifactPathFor(indexKey)
    this.assertPathContained(destPath)
    const tempPath = `${destPath}.partial`

    try {
      await writeAndInstallRawArtifact(sealed.bytes, {
        tempPath,
        destPath,
        expectedBytes: sealed.bytes.byteLength,
        expectedSha256: sealed.sha256
      })
      return await this.importArtifact({
        indexKey,
        filePath: destPath,
        canonicalTextIds: sealed.ids,
        expectedSha256: sealed.sha256,
        activate: options.activate
      })
    } catch (error) {
      this.resident = prior
      this.residentRecord = priorRecord
      throw error
    }
  }

  async activate(indexKey: IndexKey): Promise<InMemoryVectorIndex> {
    this.assertWebPivot(indexKey)
    const record = findEmbeddingIndexByKey(indexKey)
    if (!record || !record.ready) {
      throw new Error(`Embedding index not ready for ${serializeIndexKey(indexKey)}`)
    }
    this.assertPathContained(record.artifactPath)

    const buffer = await readFile(record.artifactPath)
    const sha256 = sha256Buffer(buffer)
    if (sha256.toLowerCase() !== record.rawChecksum.toLowerCase()) {
      markEmbeddingIndexUnready(record.id)
      await this.setIndexReady?.(indexKey.modelId, false)
      // Only unload if the corrupt record is the one currently resident.
      if (this.residentRecord?.id === record.id) {
        this.unload()
      }
      throw new Error(`Checksum changed for ${serializeIndexKey(indexKey)}; refusing activation`)
    }

    const entries = listEmbeddingEntries(record.id)
    if (entries.length !== record.rowCount) {
      throw new Error(`Entry count ${entries.length} != rowCount ${record.rowCount}`)
    }
    for (let i = 0; i < entries.length; i += 1) {
      if (entries[i]?.rowOffset !== i) {
        throw new Error(`embedding_entries row_offset must be contiguous 0..n-1 (gap at ${i})`)
      }
    }

    const loaded = InMemoryVectorIndex.loadSealed({
      indexKey,
      buffer,
      sha256,
      expectedSha256: record.rawChecksum,
      canonicalTextIds: entries.map((entry) => entry.canonicalTextId)
    })

    if (this.resident && this.resident !== loaded) {
      this.resident.unload()
    }

    activateEmbeddingIndexRow(record.id)
    this.resident = loaded
    this.residentRecord = findEmbeddingIndexByKey(indexKey)
    await this.setIndexReady?.(indexKey.modelId, true)
    return loaded
  }

  async loadActiveFromDisk(): Promise<InMemoryVectorIndex | null> {
    const active = getActiveEmbeddingIndex()
    if (!active || !active.ready) {
      return null
    }
    return this.activate(active.indexKey)
  }

  async deleteModel(modelId: string): Promise<void> {
    if (this.residentRecord?.indexKey.modelId === modelId) {
      this.unload()
    }
    const paths = deleteEmbeddingIndexesForModel(modelId)
    await this.setIndexReady?.(modelId, false)
    for (const filePath of paths) {
      try {
        await unlink(filePath)
      } catch {
        // file may already be gone
      }
    }
  }

  unload(): void {
    this.resident?.unload()
    this.resident = null
    this.residentRecord = null
  }

  private assertWebPivot(indexKey: IndexKey): void {
    if (indexKey.pivotId !== DESIGNATED_PIVOT_ID) {
      throw new Error(`Only pivot ${DESIGNATED_PIVOT_ID} is supported, got ${indexKey.pivotId}`)
    }
  }

  private assertPathContained(filePath: string): void {
    const absFile = resolve(filePath)
    const absRoot = resolve(this.artifactsDir)
    if (absFile !== absRoot && !absFile.startsWith(absRoot + sep)) {
      throw new Error(`Artifact path escapes artifacts directory: ${filePath}`)
    }
  }
}

export function defaultArtifactsDir(retrievalRoot: string): string {
  return join(retrievalRoot, 'artifacts')
}

export { VECTOR_DTYPE_INT8, dirname }
