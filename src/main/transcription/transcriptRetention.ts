import { getAppSettings } from '../store'
import {
  closeOpenSessionsForInterruptedRuns,
  pruneSaveLocalTranscripts
} from '../../db/repositories/transcriptRepository'
import type { TranscriptPruneResult } from '../../shared/serviceTranscript'

/**
 * Apply SAVE_LOCAL age/size prune from AppSettings (best-effort).
 * Safe to call on startup and after endRun; no-ops when days and max are both 0.
 */
export async function runTranscriptRetentionFromSettings(): Promise<TranscriptPruneResult> {
  const settings = getAppSettings()
  const retentionDays =
    typeof settings.transcriptRetentionDays === 'number'
      ? Math.max(0, settings.transcriptRetentionDays)
      : 30
  const maxMb =
    typeof settings.transcriptRetentionMaxMb === 'number'
      ? Math.max(0, settings.transcriptRetentionMaxMb)
      : 100
  return pruneSaveLocalTranscripts({
    retentionDays,
    maxBytes: maxMb > 0 ? maxMb * 1024 * 1024 : 0
  })
}

/** Close OPEN transcript sessions whose service run is no longer ACTIVE (post-interrupt). */
export async function reconcileTranscriptSessionsAfterInterrupt(): Promise<number> {
  return closeOpenSessionsForInterruptedRuns()
}
