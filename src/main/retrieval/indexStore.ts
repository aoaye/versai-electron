import { and, eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { getDb } from '../../db/db'
import * as schema from '../../db/schema'
import type { IndexKey } from '../../shared/retrieval/types'
import { serializeIndexKey } from '../../shared/retrieval/types'
import { VECTOR_ARTIFACT_HEADER_BYTES } from './vectorArtifactFormat'

export interface EmbeddingIndexRecord {
  id: string
  indexKey: IndexKey
  artifactPath: string
  rawChecksum: string
  rowCount: number
  dtype: number
  headerByteCount: number
  ready: boolean
  isActive: boolean
}

export interface EmbeddingEntryRecord {
  canonicalTextId: string
  rowOffset: number
}

function toIndexKey(row: typeof schema.embeddingIndexes.$inferSelect): IndexKey {
  return {
    modelId: row.modelId,
    pivotId: row.pivotId,
    dimension: row.dimension,
    quantization: row.quantization as IndexKey['quantization'],
    chunkProfileVersion: row.chunkProfileVersion,
    formatVersion: row.formatVersion
  }
}

function toRecord(row: typeof schema.embeddingIndexes.$inferSelect): EmbeddingIndexRecord {
  return {
    id: row.id,
    indexKey: toIndexKey(row),
    artifactPath: row.artifactPath,
    rawChecksum: row.rawChecksum,
    rowCount: row.rowCount,
    dtype: row.dtype,
    headerByteCount: row.headerByteCount,
    ready: row.ready,
    isActive: row.isActive
  }
}

export function findEmbeddingIndexByKey(indexKey: IndexKey): EmbeddingIndexRecord | null {
  const db = getDb()
  const row = db
    .select()
    .from(schema.embeddingIndexes)
    .where(
      and(
        eq(schema.embeddingIndexes.modelId, indexKey.modelId),
        eq(schema.embeddingIndexes.pivotId, indexKey.pivotId),
        eq(schema.embeddingIndexes.dimension, indexKey.dimension),
        eq(schema.embeddingIndexes.quantization, indexKey.quantization),
        eq(schema.embeddingIndexes.chunkProfileVersion, indexKey.chunkProfileVersion),
        eq(schema.embeddingIndexes.formatVersion, indexKey.formatVersion)
      )
    )
    .get()
  return row ? toRecord(row) : null
}

export function getActiveEmbeddingIndex(): EmbeddingIndexRecord | null {
  const db = getDb()
  const row = db
    .select()
    .from(schema.embeddingIndexes)
    .where(eq(schema.embeddingIndexes.isActive, true))
    .get()
  return row ? toRecord(row) : null
}

export function listEmbeddingEntries(indexId: string): EmbeddingEntryRecord[] {
  const db = getDb()
  return db
    .select({
      canonicalTextId: schema.embeddingEntries.canonicalTextId,
      rowOffset: schema.embeddingEntries.rowOffset
    })
    .from(schema.embeddingEntries)
    .where(eq(schema.embeddingEntries.indexId, indexId))
    .all()
    .sort((a, b) => a.rowOffset - b.rowOffset)
}

export function insertEmbeddingIndexDraft(input: {
  indexKey: IndexKey
  artifactPath: string
  rawChecksum: string
  rowCount: number
  dtype: number
  canonicalTextIds: readonly string[]
}): EmbeddingIndexRecord {
  return commitEmbeddingIndex({ ...input, ready: false })
}

/**
 * Atomically replace any existing row for this IndexKey with a ready index.
 * Prior metadata remains until this transaction commits, so a failure leaves the
 * previous ready index intact.
 */
export function commitReadyEmbeddingIndex(input: {
  indexKey: IndexKey
  artifactPath: string
  rawChecksum: string
  rowCount: number
  dtype: number
  canonicalTextIds: readonly string[]
}): EmbeddingIndexRecord {
  return commitEmbeddingIndex({ ...input, ready: true })
}

function commitEmbeddingIndex(input: {
  indexKey: IndexKey
  artifactPath: string
  rawChecksum: string
  rowCount: number
  dtype: number
  canonicalTextIds: readonly string[]
  ready: boolean
}): EmbeddingIndexRecord {
  const db = getDb()
  const now = new Date()
  const id = randomUUID()

  db.transaction((tx) => {
    const existing = tx
      .select({ id: schema.embeddingIndexes.id, isActive: schema.embeddingIndexes.isActive })
      .from(schema.embeddingIndexes)
      .where(
        and(
          eq(schema.embeddingIndexes.modelId, input.indexKey.modelId),
          eq(schema.embeddingIndexes.pivotId, input.indexKey.pivotId),
          eq(schema.embeddingIndexes.dimension, input.indexKey.dimension),
          eq(schema.embeddingIndexes.quantization, input.indexKey.quantization),
          eq(schema.embeddingIndexes.chunkProfileVersion, input.indexKey.chunkProfileVersion),
          eq(schema.embeddingIndexes.formatVersion, input.indexKey.formatVersion)
        )
      )
      .get()
    if (existing) {
      tx.delete(schema.embeddingIndexes).where(eq(schema.embeddingIndexes.id, existing.id)).run()
    }

    tx.insert(schema.embeddingIndexes)
      .values({
        id,
        modelId: input.indexKey.modelId,
        pivotId: input.indexKey.pivotId,
        dimension: input.indexKey.dimension,
        quantization: input.indexKey.quantization,
        chunkProfileVersion: input.indexKey.chunkProfileVersion,
        formatVersion: input.indexKey.formatVersion,
        artifactPath: input.artifactPath,
        rawChecksum: input.rawChecksum,
        rowCount: input.rowCount,
        dtype: input.dtype,
        headerByteCount: VECTOR_ARTIFACT_HEADER_BYTES,
        ready: input.ready,
        isActive: false,
        createdAt: now,
        updatedAt: now
      })
      .run()

    for (let rowOffset = 0; rowOffset < input.canonicalTextIds.length; rowOffset += 1) {
      const canonicalTextId = input.canonicalTextIds[rowOffset]
      if (!canonicalTextId) continue
      // Ensure precomputed WEB artifact verse IDs (e.g. "GEN.1.1") satisfy the
      // embedding_entries -> canonical_texts FK even before a WEB translation pack
      // has populated canonical_texts.
      tx.insert(schema.canonicalTexts)
        .values({
          id: canonicalTextId,
          normalizedText: '',
          searchText: '',
          contentHash: `canonical-verse:${canonicalTextId}`
        })
        .onConflictDoNothing()
        .run()
      tx.insert(schema.embeddingEntries)
        .values({
          indexId: id,
          canonicalTextId,
          rowOffset
        })
        .run()
    }
  })

  const created = findEmbeddingIndexByKey(input.indexKey)
  if (!created) {
    throw new Error(`Failed to insert embedding index ${serializeIndexKey(input.indexKey)}`)
  }
  return created
}

export function markEmbeddingIndexUnready(indexId: string): void {
  const db = getDb()
  db.update(schema.embeddingIndexes)
    .set({ ready: false, isActive: false, updatedAt: new Date() })
    .where(eq(schema.embeddingIndexes.id, indexId))
    .run()
}

export function markEmbeddingIndexReady(indexId: string): void {
  const db = getDb()
  db.update(schema.embeddingIndexes)
    .set({ ready: true, updatedAt: new Date() })
    .where(eq(schema.embeddingIndexes.id, indexId))
    .run()
}

export function activateEmbeddingIndexRow(indexId: string): void {
  const db = getDb()
  db.transaction((tx) => {
    tx.update(schema.embeddingIndexes).set({ isActive: false, updatedAt: new Date() }).run()
    tx.update(schema.embeddingIndexes)
      .set({ isActive: true, ready: true, updatedAt: new Date() })
      .where(eq(schema.embeddingIndexes.id, indexId))
      .run()
  })
}

export function deleteEmbeddingIndexesForModel(modelId: string): string[] {
  const db = getDb()
  const rows = db
    .select()
    .from(schema.embeddingIndexes)
    .where(eq(schema.embeddingIndexes.modelId, modelId))
    .all()
  const paths = rows.map((row) => row.artifactPath)
  db.delete(schema.embeddingIndexes).where(eq(schema.embeddingIndexes.modelId, modelId)).run()
  return paths
}

export function clearActiveEmbeddingIndex(): void {
  const db = getDb()
  db.update(schema.embeddingIndexes)
    .set({ isActive: false, updatedAt: new Date() })
    .where(eq(schema.embeddingIndexes.isActive, true))
    .run()
}
