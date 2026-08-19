import { isDatabaseInitialized } from '../db/db'
import { getInstalledBibles } from '../db/repositories/bibleRepository'
import {
  backfillTranslation,
  DEFAULT_BACKFILL_BATCH_SIZE,
  getBackfillStatus,
  type BackfillBatchResult,
  type TranslationBackfillStatus
} from '../db/migrateCanonicalVerses'
import { getMainWindow } from './windowManager'
import { scheduleChunkGeneration } from './chunkGenerationDriver'

let backfillLoopRunning = false
let backfillLoopScheduled = false

function emitBackfillProgress(
  status: TranslationBackfillStatus,
  batch: Pick<BackfillBatchResult, 'processed' | 'complete'>
): void {
  const win = getMainWindow()
  if (win && !win.isDestroyed()) {
    win.webContents.send('canonical:backfill-progress', {
      ...status,
      processed: batch.processed,
      complete: batch.complete
    })
  }
}

async function runBackfillLoop(): Promise<void> {
  if (backfillLoopRunning) {
    backfillLoopScheduled = true
    return
  }

  backfillLoopRunning = true
  try {
    do {
      backfillLoopScheduled = false
      const translations = await getInstalledBibles()

      for (const translation of translations) {
        let result = backfillTranslation(translation.id, DEFAULT_BACKFILL_BATCH_SIZE)
        while (!result.complete) {
          const status = getBackfillStatus().find((entry) => entry.translationId === translation.id)
          if (status) {
            emitBackfillProgress(status, result)
          }
          await new Promise<void>((resolve) => setImmediate(resolve))
          result = backfillTranslation(translation.id, DEFAULT_BACKFILL_BATCH_SIZE)
        }

        const finalStatus = getBackfillStatus().find(
          (entry) => entry.translationId === translation.id
        )
        if (finalStatus && result.processed > 0) {
          emitBackfillProgress(finalStatus, result)
        }
      }
    } while (backfillLoopScheduled)
    scheduleChunkGeneration()
  } catch (error: unknown) {
    console.error('[canonical-backfill] loop failed:', error)
  } finally {
    backfillLoopRunning = false
  }
}

/** Starts background canonical backfill after the UI is interactive. */
export function startCanonicalBackfill(): void {
  if (!isDatabaseInitialized()) {
    console.error('[canonical-backfill] skipped: database is not initialized')
    return
  }
  void runBackfillLoop()
}

/** Re-queue backfill after a new translation is installed. */
export function scheduleCanonicalBackfill(): void {
  if (backfillLoopRunning) {
    backfillLoopScheduled = true
    return
  }
  startCanonicalBackfill()
}
