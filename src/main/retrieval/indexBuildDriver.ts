import { and, eq } from 'drizzle-orm'
import { getDb } from '../../db/db'
import * as schema from '../../db/schema'
import {
  DEFAULT_CHUNK_PROFILE_VERSION,
  DESIGNATED_PIVOT_ID,
  VECTOR_ARTIFACT_FORMAT_VERSION,
  type IndexKey
} from '../../shared/retrieval/types'
import type { IndexService } from './indexActivation'
import { findEmbeddingIndexByKey } from './indexStore'
import type { ModelManager } from './modelManager'
import { getModelManifest } from './modelManifest'
import { InMemoryVectorIndex } from './vectorIndex'
import { EMBEDDING_BATCH_SIZE } from './transformersEmbeddingEngine'
import { scheduleEmbeddingBatchWithRetry } from './batchSchedule'
import { MlJobCancelledError } from '../transcription/mlSerialize'

export const EMBEDDING_INDEX_BATCH_SIZE = EMBEDDING_BATCH_SIZE

/**
 * Stable v1 row order: FULL_VERSE WEB chunks ordered by min(canonical verse ordinal),
 * then canonical_text_id. One row per unique canonical_text.
 */
export function listFullVerseCanonicalTextIds(pivotId: string = DESIGNATED_PIVOT_ID): string[] {
  const db = getDb()
  const rows = db
    .select({
      canonicalTextId: schema.retrievalChunks.canonicalTextId,
      startVerseId: schema.retrievalChunks.startVerseId
    })
    .from(schema.retrievalChunks)
    .where(
      and(
        eq(schema.retrievalChunks.pivotId, pivotId),
        eq(schema.retrievalChunks.chunkType, 'FULL_VERSE')
      )
    )
    .all()

  const ordinalByVerse = new Map(
    db
      .select({
        id: schema.canonicalVerses.id,
        ordinal: schema.canonicalVerses.ordinal
      })
      .from(schema.canonicalVerses)
      .all()
      .map((row) => [row.id, row.ordinal] as const)
  )

  const best = new Map<string, number>()
  for (const row of rows) {
    const ordinal = ordinalByVerse.get(row.startVerseId) ?? Number.MAX_SAFE_INTEGER
    const current = best.get(row.canonicalTextId)
    if (current === undefined || ordinal < current) {
      best.set(row.canonicalTextId, ordinal)
    }
  }

  return [...best.entries()]
    .sort((a, b) => {
      if (a[1] !== b[1]) return a[1] - b[1]
      return a[0].localeCompare(b[0])
    })
    .map(([id]) => id)
}

/**
 * All 31,102 canonical verse IDs in ordinal order (`GEN.1.1` .. `REV.22.21`).
 * Used when importing a precomputed 31,102-row WEB VRSI matrix before a WEB
 * translation pack has been locally imported into `retrieval_chunks`.
 */
export function listCanonicalVerseIdsInOrdinalOrder(): string[] {
  const db = getDb()
  return db
    .select({ id: schema.canonicalVerses.id })
    .from(schema.canonicalVerses)
    .orderBy(schema.canonicalVerses.ordinal)
    .all()
    .map((row) => row.id)
}

export function indexKeyForModel(modelId: string): IndexKey {
  const manifest = getModelManifest(modelId)
  if (!manifest) {
    throw new Error(`Unknown model id: ${modelId}`)
  }
  return {
    modelId: manifest.id,
    pivotId: DESIGNATED_PIVOT_ID,
    dimension: manifest.embeddingDimension,
    quantization: 'int8',
    chunkProfileVersion: DEFAULT_CHUNK_PROFILE_VERSION,
    formatVersion: VECTOR_ARTIFACT_FORMAT_VERSION
  }
}

export async function ensureIndexForModel(options: {
  modelId: string
  modelManager: ModelManager
  indexService: IndexService
  /** When true, allow engine load for indexing even if search-active is gated. */
  loadEngineForIndexing?: () => Promise<void>
  signal?: AbortSignal
}): Promise<void> {
  const { modelId, modelManager, indexService } = options
  const indexKey = indexKeyForModel(modelId)

  if (findEmbeddingIndexByKey(indexKey)?.ready) {
    await indexService.activate(indexKey)
    await modelManager.setIndexReady(modelId, true)
    return
  }

  const chunkTextIds = listFullVerseCanonicalTextIds()
  const precomputedPath = modelManager.getInstalledArtifactPath(indexKey)
  if (precomputedPath) {
    const importIds = chunkTextIds.length > 0 ? chunkTextIds : listCanonicalVerseIdsInOrdinalOrder()
    if (importIds.length > 0) {
      try {
        await indexService.importArtifact({
          indexKey,
          filePath: precomputedPath,
          canonicalTextIds: importIds,
          activate: true
        })
        return
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        console.warn(
          `[retrieval] Precomputed artifact for ${modelId} failed validation (${message}); building locally`
        )
      }
    }
  }

  const canonicalTextIds = chunkTextIds
  if (canonicalTextIds.length === 0) {
    throw new Error('No FULL_VERSE WEB chunks available to build or map an embedding index')
  }

  await options.loadEngineForIndexing?.()
  const engine = modelManager.getActiveEngine()
  if (!engine) {
    throw new Error(`No embedding engine available to build index for ${modelId}`)
  }

  const startEpoch = modelManager.getEngineEpoch()
  const texts = loadCanonicalTexts(canonicalTextIds)
  const builder = new InMemoryVectorIndex(indexKey)

  for (let start = 0; start < canonicalTextIds.length; start += EMBEDDING_INDEX_BATCH_SIZE) {
    if (options.signal?.aborted) {
      throw new MlJobCancelledError('abort_signal')
    }
    if (modelManager.getEngineEpoch() !== startEpoch) {
      throw new Error('Embedding model changed during index build')
    }

    const batchIds = canonicalTextIds.slice(start, start + EMBEDDING_INDEX_BATCH_SIZE)
    const batchTexts = texts.slice(start, start + EMBEDDING_INDEX_BATCH_SIZE)
    const batchVectors = await scheduleEmbeddingBatchWithRetry(
      () => engine.embed(batchTexts, 'passage'),
      { signal: options.signal }
    )

    if (options.signal?.aborted) {
      throw new MlJobCancelledError('abort_signal')
    }
    if (modelManager.getEngineEpoch() !== startEpoch) {
      throw new Error('Embedding model changed during index build')
    }
    if (batchVectors.length !== batchIds.length) {
      throw new Error('EmbeddingEngine returned a different row count than canonical texts')
    }

    builder.upsert(batchIds, batchVectors)

    if (start + EMBEDDING_INDEX_BATCH_SIZE < canonicalTextIds.length) {
      await new Promise<void>((resolve) => setImmediate(resolve))
    }
  }

  await indexService.sealAndInstall({ index: builder, activate: true })
}

function loadCanonicalTexts(ids: readonly string[]): string[] {
  const db = getDb()
  const byId = new Map(
    db
      .select({
        id: schema.canonicalTexts.id,
        normalizedText: schema.canonicalTexts.normalizedText
      })
      .from(schema.canonicalTexts)
      .all()
      .map((row) => [row.id, row.normalizedText] as const)
  )
  return ids.map((id) => {
    const text = byId.get(id)
    if (text === undefined) {
      throw new Error(`Missing canonical_text ${id}`)
    }
    return text
  })
}
