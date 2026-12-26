import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'
import {
  bibleTranslations,
  books,
  canonicalTexts,
  canonicalVerses,
  retrievalChunks
} from '../../../src/db/schema'
import { ensureIndexForModel } from '../../../src/main/retrieval/indexBuildDriver'
import { ModelManager } from '../../../src/main/retrieval/modelManager'
import type { IndexService } from '../../../src/main/retrieval/indexActivation'
import type { InMemoryVectorIndex } from '../../../src/main/retrieval/vectorIndex'
import {
  MlJobCancelledError,
  resetMlSchedulerForTests,
  scheduleMl
} from '../../../src/main/transcription/mlSerialize'

async function seedFullVerseChunks(count: number): Promise<void> {
  const db = getDb()
  const now = new Date()
  db.insert(bibleTranslations)
    .values({
      id: 'WEB',
      name: 'World English Bible',
      language: 'English',
      createdAt: now,
      updatedAt: now
    })
    .onConflictDoNothing()
    .run()

  db.insert(books)
    .values({
      id: 'GEN',
      testament: 'OT',
      chapterCount: 50
    })
    .onConflictDoNothing()
    .run()

  for (let i = 0; i < count; i += 1) {
    const verseId = `GEN.1.${i + 1}`
    const ctId = `ct-${i + 1}`
    db.insert(canonicalVerses)
      .values({
        id: verseId,
        bookId: 'GEN',
        chapter: 1,
        verse: i + 1,
        ordinal: i + 1
      })
      .onConflictDoNothing()
      .run()
    db.insert(canonicalTexts)
      .values({
        id: ctId,
        normalizedText: `Verse text ${i + 1}`,
        searchText: `verse text ${i + 1}`,
        contentHash: `hash-${i + 1}`
      })
      .run()
    db.insert(retrievalChunks)
      .values({
        id: `chunk-${i + 1}`,
        canonicalTextId: ctId,
        chunkType: 'FULL_VERSE',
        pivotId: 'WEB',
        startVerseId: verseId,
        endVerseId: verseId,
        startSegmentIndex: null,
        endSegmentIndex: null,
        createdAt: now
      })
      .run()
  }
}

describe('ensureIndexForModel batch yield & ASR priority (CLN-13)', () => {
  let rootDir: string

  beforeEach(async () => {
    createTestDatabase({ seedCanonical: false, finalizeCanonical: false })
    resetMlSchedulerForTests()
    rootDir = await mkdtemp(join(tmpdir(), 'versai-index-yield-'))
  })

  afterEach(async () => {
    resetMlSchedulerForTests()
    closeActiveTestDatabase()
    await rm(rootDir, { recursive: true, force: true })
  })

  it('embeds in 32-verse scheduleMl batches, yields to live ASR, and retries asr_priority cancellation', async () => {
    await seedFullVerseChunks(70)

    const order: string[] = []
    let releaseSecondBatch!: () => void
    let callCount = 0

    const manager = await ModelManager.create({
      rootDir,
      allowEngineOnlyActivate: true,
      createEngine: async (manifest) => ({
        id: manifest.id,
        nativeDimension: manifest.nativeDimension,
        crossLingual: manifest.crossLingual,
        appliesPrefixes: false,
        embed: async (texts) => {
          callCount += 1
          const callNo = callCount
          order.push(`embed-${callNo}:${texts.length}`)
          if (callNo === 2) {
            await new Promise<void>((resolve) => {
              releaseSecondBatch = resolve
            })
          }
          return texts.map(() => new Float32Array(manifest.nativeDimension).fill(0.1))
        }
      })
    })
    await manager.install('accurate-embeddinggemma-300m')

    let sealedIndex: InMemoryVectorIndex | null = null
    const fakeIndexService = {
      sealAndInstall: jest.fn(async ({ index }: { index: InMemoryVectorIndex }) => {
        sealedIndex = index
        return {
          id: 'idx-1',
          indexKey: index.indexKey,
          artifactPath: 'unused',
          rawChecksum: 'abc',
          rowCount: index.seal().ids.length,
          dtype: 'int8',
          ready: true,
          isActive: true
        }
      })
    } as unknown as IndexService

    const buildPromise = ensureIndexForModel({
      modelId: 'accurate-embeddinggemma-300m',
      modelManager: manager,
      indexService: fakeIndexService,
      loadEngineForIndexing: async () => {
        await manager.loadEngineForIndexing('accurate-embeddinggemma-300m')
      }
    })

    // Wait until batch 2 holds the ML scheduler lock
    while (!releaseSecondBatch) {
      await new Promise((r) => setTimeout(r, 5))
    }

    // Enqueue a high-priority ASR job while batch 2 is active and release batch 2
    const asrPromise = scheduleMl({ class: 'asr' }, async () => {
      order.push('asr')
      return 'ok'
    })
    releaseSecondBatch()

    await asrPromise
    await buildPromise

    // ASR must execute before batch 3 rather than waiting behind all 70 verses
    const asrIdx = order.indexOf('asr')
    const thirdBatchIdx = order.indexOf('embed-3:6')
    expect(asrIdx).toBeGreaterThan(-1)
    expect(thirdBatchIdx).toBeGreaterThan(asrIdx)
    expect(sealedIndex).not.toBeNull()
    expect(sealedIndex!.seal().ids).toHaveLength(70)
  })

  it('retries cleanly when a queued batch is cancelled with asr_priority before running', async () => {
    await seedFullVerseChunks(35)

    const batchSizes: number[] = []
    const manager = await ModelManager.create({
      rootDir,
      allowEngineOnlyActivate: true,
      createEngine: async (manifest) => ({
        id: manifest.id,
        nativeDimension: manifest.nativeDimension,
        crossLingual: manifest.crossLingual,
        appliesPrefixes: false,
        embed: async (texts) => {
          batchSizes.push(texts.length)
          return texts.map(() => new Float32Array(manifest.nativeDimension).fill(0.1))
        }
      })
    })
    await manager.install('accurate-embeddinggemma-300m')
    await manager.loadEngineForIndexing('accurate-embeddinggemma-300m')

    // Hold lock initially with an unrelated ASR job so batch 1 queues, then cancel it via a second ASR job
    let releaseFirstAsr!: () => void
    const firstAsr = scheduleMl(
      { class: 'asr' },
      () =>
        new Promise<void>((resolve) => {
          releaseFirstAsr = resolve
        })
    )
    await new Promise((r) => setTimeout(r, 5))

    const fakeIndexService = {
      sealAndInstall: jest.fn(async ({ index }: { index: InMemoryVectorIndex }) => ({
        id: 'idx-2',
        indexKey: index.indexKey,
        artifactPath: 'unused',
        rawChecksum: 'abc',
        rowCount: index.seal().ids.length,
        dtype: 'int8',
        ready: true,
        isActive: true
      }))
    } as unknown as IndexService

    const buildPromise = ensureIndexForModel({
      modelId: 'accurate-embeddinggemma-300m',
      modelManager: manager,
      indexService: fakeIndexService
    })
    await new Promise((r) => setTimeout(r, 10))

    // Enqueue a second ASR job which cancels queued embedding batch 1 with asr_priority
    const secondAsr = scheduleMl({ class: 'asr' }, async () => 'asr-2')
    releaseFirstAsr()
    await firstAsr
    await secondAsr
    await buildPromise

    expect(batchSizes).toEqual([32, 3])
  })

  it('aborts cleanly when signal is aborted without sealing', async () => {
    await seedFullVerseChunks(40)

    const controller = new AbortController()
    const manager = await ModelManager.create({
      rootDir,
      allowEngineOnlyActivate: true,
      createEngine: async (manifest) => ({
        id: manifest.id,
        nativeDimension: manifest.nativeDimension,
        crossLingual: manifest.crossLingual,
        appliesPrefixes: false,
        embed: async (texts) => {
          controller.abort()
          return texts.map(() => new Float32Array(manifest.nativeDimension).fill(0.1))
        }
      })
    })
    await manager.install('accurate-embeddinggemma-300m')
    await manager.loadEngineForIndexing('accurate-embeddinggemma-300m')

    const sealAndInstall = jest.fn()
    await expect(
      ensureIndexForModel({
        modelId: 'accurate-embeddinggemma-300m',
        modelManager: manager,
        indexService: { sealAndInstall } as unknown as IndexService,
        signal: controller.signal
      })
    ).rejects.toBeInstanceOf(MlJobCancelledError)
    expect(sealAndInstall).not.toHaveBeenCalled()
  })
})
