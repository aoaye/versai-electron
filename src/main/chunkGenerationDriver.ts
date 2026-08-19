import { isDatabaseInitialized } from '../db/db'
import {
  generateChunksForPivot,
  getChunkGenerationStatus,
  DEFAULT_CHUNK_BOOK_BATCH,
  type ChunkGenerationBatchResult,
  type PivotChunkGenerationStatus
} from '../db/migrateChunks'
import {
  DEFAULT_CHUNK_PROFILE,
  DESIGNATED_PIVOT_ID,
  type ChunkType
} from '../shared/retrieval/types'
import { getMainWindow } from './windowManager'

let generationLoopRunning = false
let generationLoopScheduled = false
let requestedTypes: readonly ChunkType[] = DEFAULT_CHUNK_PROFILE

function emitProgress(
  status: PivotChunkGenerationStatus,
  batch: Pick<ChunkGenerationBatchResult, 'processedBooks' | 'complete'>
): void {
  const win = getMainWindow()
  if (win && !win.isDestroyed()) {
    win.webContents.send('retrieval:chunk-generation-progress', {
      ...status,
      processedBooksDelta: batch.processedBooks,
      complete: batch.complete
    })
  }
}

async function runGenerationLoop(): Promise<void> {
  if (generationLoopRunning) {
    generationLoopScheduled = true
    return
  }

  generationLoopRunning = true
  try {
    do {
      generationLoopScheduled = false
      let result = generateChunksForPivot(
        DESIGNATED_PIVOT_ID,
        requestedTypes,
        DEFAULT_CHUNK_BOOK_BATCH
      )
      while (!result.complete) {
        emitProgress(getChunkGenerationStatus(DESIGNATED_PIVOT_ID), result)
        await new Promise<void>((resolve) => setImmediate(resolve))
        result = generateChunksForPivot(
          DESIGNATED_PIVOT_ID,
          requestedTypes,
          DEFAULT_CHUNK_BOOK_BATCH
        )
      }
      emitProgress(getChunkGenerationStatus(DESIGNATED_PIVOT_ID), result)
    } while (generationLoopScheduled)
  } catch (error: unknown) {
    console.error('[chunk-generation] loop failed:', error)
  } finally {
    generationLoopRunning = false
  }
}

export function startChunkGeneration(types?: readonly ChunkType[]): void {
  if (!isDatabaseInitialized()) {
    console.error('[chunk-generation] skipped: database is not initialized')
    return
  }
  if (types && types.length > 0) {
    requestedTypes = types
  }
  void runGenerationLoop()
}

export function scheduleChunkGeneration(types?: readonly ChunkType[]): void {
  if (types && types.length > 0) {
    requestedTypes = types
  }
  if (generationLoopRunning) {
    generationLoopScheduled = true
    return
  }
  startChunkGeneration(requestedTypes)
}
