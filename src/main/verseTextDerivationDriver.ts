import { isDatabaseInitialized } from '../db/db'
import { getInstalledBibles } from '../db/repositories/bibleRepository'
import { deriveTranslation, DEFAULT_DERIVATION_BATCH_SIZE } from '../db/migrateVerseText'

let derivationLoopRunning = false
let derivationLoopScheduled = false

async function runDerivationLoop(): Promise<void> {
  if (derivationLoopRunning) {
    derivationLoopScheduled = true
    return
  }

  derivationLoopRunning = true
  try {
    do {
      derivationLoopScheduled = false
      const translations = await getInstalledBibles()

      for (const translation of translations) {
        let result = deriveTranslation(translation.id, DEFAULT_DERIVATION_BATCH_SIZE)
        while (!result.complete) {
          await new Promise<void>((resolve) => setImmediate(resolve))
          result = deriveTranslation(translation.id, DEFAULT_DERIVATION_BATCH_SIZE)
        }
      }
    } while (derivationLoopScheduled)
  } catch (error: unknown) {
    console.error('[verse-text-derivation] loop failed:', error)
  } finally {
    derivationLoopRunning = false
  }
}

/** Starts background verse text derivation after the UI is interactive. */
export function startVerseTextDerivation(): void {
  if (!isDatabaseInitialized()) {
    console.error('[verse-text-derivation] skipped: database is not initialized')
    return
  }
  void runDerivationLoop()
}

/** Re-queue derivation after a new translation is installed. */
export function scheduleVerseTextDerivation(): void {
  if (derivationLoopRunning) {
    derivationLoopScheduled = true
    return
  }
  startVerseTextDerivation()
}
