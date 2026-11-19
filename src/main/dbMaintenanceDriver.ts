import { isDatabaseInitialized, runCanonicalBibleVersesCleanupWithLogging } from '../db/db'
import { migrateSongsCanonicalBatch } from '../db/migrateSongsCanonical'
import { ensureSongsFtsReady } from '../db/songFts'
import { ensureScriptureFtsReady } from '../db/scriptureFts'
import { ensureArchiveChunksFtsReady } from '../db/archiveFts'

let maintenanceRunning = false
let maintenanceScheduled = false
let currentRunPromise: Promise<void> | null = null

function yieldImmediate(): Promise<void> {
  return new Promise<void>((resolve) => setImmediate(resolve))
}

async function runMaintenanceLoop(): Promise<void> {
  if (maintenanceRunning) {
    maintenanceScheduled = true
    return
  }

  maintenanceRunning = true
  try {
    do {
      maintenanceScheduled = false
      if (!isDatabaseInitialized()) return

      await yieldImmediate()
      if (!isDatabaseInitialized()) return
      runCanonicalBibleVersesCleanupWithLogging()

      await yieldImmediate()
      if (!isDatabaseInitialized()) return
      try {
        ensureSongsFtsReady()
      } catch (err) {
        console.warn('[db-maintenance] songs_fts readiness failed:', err)
      }

      await yieldImmediate()
      if (!isDatabaseInitialized()) return
      try {
        ensureScriptureFtsReady()
      } catch (err) {
        console.warn('[db-maintenance] scripture_fts readiness failed:', err)
      }

      await yieldImmediate()
      if (!isDatabaseInitialized()) return
      try {
        ensureArchiveChunksFtsReady()
      } catch (err) {
        console.warn('[db-maintenance] archive_chunks_fts readiness failed:', err)
      }

      try {
        let guard = 0
        while (guard < 10_000 && isDatabaseInitialized()) {
          await yieldImmediate()
          if (!isDatabaseInitialized()) return
          const batch = migrateSongsCanonicalBatch()
          if (batch.complete) break
          guard += 1
        }
        if (guard >= 10_000) {
          console.error(
            '[db-maintenance] song canonical migration did not complete within batch budget'
          )
        }
      } catch (err) {
        console.warn('[db-maintenance] song canonical migration failed:', err)
      }
    } while (maintenanceScheduled && isDatabaseInitialized())
  } catch (error: unknown) {
    console.error('[db-maintenance] loop failed:', error)
  } finally {
    maintenanceRunning = false
  }
}

/** Starts non-critical DB cleanup, backfill, and FTS readiness checks after the UI is interactive. */
export function startDeferredDbMaintenance(): void {
  if (!isDatabaseInitialized()) {
    console.error('[db-maintenance] skipped: database is not initialized')
    return
  }
  if (maintenanceRunning) {
    maintenanceScheduled = true
    return
  }
  currentRunPromise = runMaintenanceLoop().finally(() => {
    currentRunPromise = null
  })
}

export async function awaitDeferredDbMaintenanceForTests(): Promise<void> {
  if (currentRunPromise) {
    await currentRunPromise
  }
}

export function resetDeferredDbMaintenanceForTests(): void {
  maintenanceRunning = false
  maintenanceScheduled = false
  currentRunPromise = null
}
