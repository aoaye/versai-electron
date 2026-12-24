import { startProjection } from '../knowledgeGraph/graphRepository'
/**
 * Wire production archive-ingest runtime hooks (document loader, live yield, disk path).
 * Call once after DB init / IPC registration — safe to call multiple times.
 */

import { app } from 'electron'
import { eq } from 'drizzle-orm'
import { getDb } from '../../db/db'
import { serviceRuns } from '../../db/schema'
import { getAudienceWindow, getStageWindow, getStreamWindow } from '../windowManager'
import { getTranscriptionHost } from '../transcription/transcriptionHost'
import { loadArchiveDocumentsForSource } from './documentLoader'
import { setArchiveDocumentLoader } from './archiveIngestHost'
import { setArchiveLiveWorkloadProvider } from './liveWorkload'
import { setArchiveUserDataPath } from './diskGuard'
import { setArchiveMaintenanceDocumentLoader } from './archiveMaintenanceHost'

let installed = false
let stopProjection: (() => void) | undefined

function windowOpen(
  win:
    | ReturnType<typeof getAudienceWindow>
    | ReturnType<typeof getStageWindow>
    | ReturnType<typeof getStreamWindow>
): boolean {
  return win != null && !win.isDestroyed()
}

function peekServiceRunActive(): boolean {
  try {
    const row = getDb()
      .select({ id: serviceRuns.id })
      .from(serviceRuns)
      .where(eq(serviceRuns.status, 'ACTIVE'))
      .get()
    return row != null
  } catch {
    return false
  }
}

export function installArchiveIngestRuntime(): void {
  if (installed) return
  installed = true
  stopProjection = startProjection()

  try {
    if (app?.isReady?.()) {
      setArchiveUserDataPath(app.getPath('userData'))
    }
  } catch {
    // Unit tests / non-Electron hosts: leave disk path unset (provider override or fallback).
  }

  setArchiveDocumentLoader(loadArchiveDocumentsForSource)
  setArchiveMaintenanceDocumentLoader(loadArchiveDocumentsForSource)
  setArchiveLiveWorkloadProvider(() => {
    let asrBusy = false
    try {
      const asrPhase = getTranscriptionHost().getStatus().phase
      asrBusy = asrPhase === 'running' || asrPhase === 'loading'
    } catch {
      asrBusy = false
    }

    let presentationBusy = false
    try {
      presentationBusy =
        windowOpen(getAudienceWindow()) ||
        windowOpen(getStageWindow()) ||
        windowOpen(getStreamWindow())
    } catch {
      presentationBusy = false
    }

    return {
      serviceRunActive: peekServiceRunActive(),
      asrBusy,
      presentationBusy
    }
  })
}

/** Test-only reset so suites can reinstall. */
export function resetArchiveIngestRuntimeInstallForTests(): void {
  installed = false
  stopProjection?.()
}
