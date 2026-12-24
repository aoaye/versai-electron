import { startProjection } from './knowledgeGraph/graphRepository'
import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { finishOperatorSession, finishOperatorSessionSync } from './autosaveService'
import { guardOperatorExit } from './operatorExit'
import path from 'node:path'
import { electronApp, optimizer } from '@electron-toolkit/utils'
import {
  createMainWindow,
  createSplashWindow,
  getMainWindow,
  getSplashWindow
} from './windowManager'
import { registerIpcHandlers } from './ipc/registerIpcHandlers'
import { installMediaPermissionHandler } from './audio/mediaPermissions'
import { setupAppMenu } from './menu'
import { initAutoUpdater } from './updateManager'
import { initDatabase, isDatabaseInitialized, markInterruptedOnStartup } from '../db'
import { releaseRunCapabilityFreeze } from './entitlements/runCapabilityFreeze'
import { startDeferredDbMaintenance } from './dbMaintenanceDriver'
import { startVerseTextDerivation } from './verseTextDerivationDriver'
import { startChunkGeneration } from './chunkGenerationDriver'
import { autoActivateBundledRetrievalModel } from './modelManagerDriver'
import { resolveBundledRetrievalDir } from './retrieval/bundledArtifacts'
import { disposeEmbeddingHost } from './retrieval/embeddingHost'
import { registerLocalFileScheme, registerLocalFileProtocolHandler } from './localFileProtocol'
import { ensureRendererOrigin, stopRendererOrigin } from './rendererOrigin'
import { closeAllWorkspacePopouts } from './workspacePopoutWindows'
import { setAppQuitting } from './crashRecovery'
import { writeLogSync } from './diagnostics/logger'
import { getRecordingStatus, stopRecording } from './recording/recordingService'
import { getNdiOutputService } from './ndi/ndiOutputService'
import { getLocalControlService } from './localControl/localControlService'
import { initLocalControlSecurityRuntime } from './localControl/securityRuntime'
import {
  getSyncedProductionState,
  setRendererWindowProvider
} from './localControl/rendererCommandBridge'
import {
  emptyProductionStateSnapshot,
  setProductionStateProvider
} from './localControl/stateProvider'
import { getActiveServiceRunId, nowServiceUs } from '../db/serviceClock'
import { getMidiControlService } from './midiControl/midiControlService'
import { getLightingControlService } from './lightingControl/lightingControlService'
import { getCueSchedulerService } from './timecodeCues/cueSchedulerService'
import { loadStandby } from './standby'
import { getAppSettings } from './store'
import { normalizeLocalControlSettings } from '../shared/localControl'
import { normalizeMidiControlSettings } from '../shared/midiControl'
import { normalizeLightingControlSettings } from '../shared/lightingControl'
import { normalizeTimecodeCuesSettings } from '../shared/timecodeCues'

// Keep Electron's existing versai-electron profile directory when branding the app.
if (app.isPackaged) {
  const profilePath = app.getPath('userData')
  app.setName('VersAI')
  app.setPath('userData', profilePath)
}

// Must be registered before app ready
registerLocalFileScheme()
app.commandLine.appendSwitch('enable-transparent-visuals')

let rendererReadyListenerRegistered = false

function createWindow(): void {
  const existingSplash = getSplashWindow()
  if (!existingSplash || existingSplash.isDestroyed()) {
    createSplashWindow()
  }
  const win = createMainWindow()
  const respond = guardOperatorExit(app, win, finishOperatorSession)
  ipcMain.on('window:exit-response', respond)
  win.once('closed', () => ipcMain.removeListener('window:exit-response', respond))

  if (!rendererReadyListenerRegistered) {
    rendererReadyListenerRegistered = true
    ipcMain.on('renderer-ready', () => {
      const splash = getSplashWindow()
      if (splash && !splash.isDestroyed()) {
        splash.close()
      }
      const main = getMainWindow()
      if (main && !main.isDestroyed()) {
        main.show()
      }
      if (!isDatabaseInitialized()) {
        return
      }
      startDeferredDbMaintenance()
      startVerseTextDerivation()
      startChunkGeneration()
      void autoActivateBundledRetrievalModel().catch((error) => {
        console.warn(
          `[retrieval] Auto-activation skipped: ${error instanceof Error ? error.message : String(error)}`
        )
      })
    })
  }
}

function formatDatabaseInitFailure(message: string): string {
  if (message.includes('NODE_MODULE_VERSION') || message.includes('native binding missing')) {
    return `${message}\n\nReinstall VersAI to restore its SQLite component. Keep your library and backups.`
  }
  return message
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(async () => {
  loadStandby()
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')

  process.env.VERSAI_TRANSFORMERS_CACHE_DIR = path.join(
    app.getPath('userData'),
    'models',
    'transformers'
  )
  const bundledRetrievalDir = resolveBundledRetrievalDir(app.getAppPath())
  if (bundledRetrievalDir) {
    process.env.VERSAI_BUNDLED_RETRIEVAL_DIR = bundledRetrievalDir
  }

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Serve local media with Windows-safe path resolution + HTTP Range support
  registerLocalFileProtocolHandler()

  // Show splash window immediately before synchronous database migrations/seeding.
  const splash = createSplashWindow()
  await new Promise<void>((resolve) => {
    let settled = false
    const done = (): void => {
      if (settled) return
      settled = true
      resolve()
    }
    const timer = setTimeout(done, 250)
    splash.once('ready-to-show', () => {
      clearTimeout(timer)
      done()
    })
  })

  // Initialize SQLite database and run core migrations (defer non-critical FTS/backfills until renderer-ready)
  try {
    initDatabase({ deferMaintenance: true })
    markInterruptedOnStartup()
    // INTERRUPTED runs must not keep a fabricated ACTIVE freeze across restart (VRS-188).
    releaseRunCapabilityFreeze()
    // VRS-218: close OPEN transcript sessions for interrupted runs, then SAVE_LOCAL prune.
    try {
      const { reconcileTranscriptSessionsAfterInterrupt, runTranscriptRetentionFromSettings } =
        await import('./transcription/transcriptRetention')
      await reconcileTranscriptSessionsAfterInterrupt()
      await runTranscriptRetentionFromSettings()
    } catch (err) {
      console.warn('[transcript-persist] startup retention reconcile failed', err)
    }
    // VRS-276: close any diarization runs left RUNNING by an interrupted service run.
    try {
      const { closeOpenDiarizationRunsForInterruptedRuns } =
        await import('./speakerDiarization/speakerDiarizationHost')
      await closeOpenDiarizationRunsForInterruptedRuns()
    } catch (err) {
      console.warn('[speaker-diarization] startup close-open reconcile failed', err)
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    console.error('[database] init failed:', message)
    writeLogSync('error', 'database', 'Database init failed', { message })
    const activeSplash = getSplashWindow()
    if (activeSplash && !activeSplash.isDestroyed()) {
      activeSplash.close()
    }
    dialog.showErrorBox('Database failed to start', formatDatabaseInitFailure(message))
  }

  try {
    await ensureRendererOrigin()
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[renderer-origin] failed to start:', message)
    writeLogSync('error', 'system', 'Renderer origin failed to start', { message })
    if (!process.env['ELECTRON_RENDERER_URL']) {
      dialog.showErrorBox('Renderer failed to start', message)
      app.quit()
      return
    }
  }

  // IPC test
  ipcMain.on('ping', () => console.log('pong'))
  initAutoUpdater()
  registerIpcHandlers()
  if (isDatabaseInitialized()) app.once('will-quit', startProjection())
  installMediaPermissionHandler()
  setupAppMenu()
  initLocalControlSecurityRuntime(path.join(app.getPath('userData'), 'local-control'))
  setRendererWindowProvider(() => getMainWindow())
  setProductionStateProvider(() => {
    const synced = getSyncedProductionState()
    return {
      ...emptyProductionStateSnapshot(),
      ...synced,
      serviceRunId: synced.serviceRunId ?? getActiveServiceRunId(),
      serviceTimeUs: nowServiceUs() ?? synced.serviceTimeUs ?? null
    }
  })
  getLocalControlService().applySettingsSync(
    normalizeLocalControlSettings(getAppSettings().localControl)
  )
  getMidiControlService().applySettingsEnabled(
    normalizeMidiControlSettings(getAppSettings().midiControl).enabled
  )
  void getMidiControlService()
    .ensureLoaded()
    .catch((err) => console.error('[midi-control] ensureLoaded failed:', err))
  getLightingControlService().applySettingsEnabled(
    normalizeLightingControlSettings(getAppSettings().lightingControl).enabled
  )
  void getLightingControlService()
    .ensureLoaded()
    .catch((err) => console.error('[lighting-control] ensureLoaded failed:', err))
  getCueSchedulerService().applySettingsEnabled(
    normalizeTimecodeCuesSettings(getAppSettings().timecodeCues).enabled
  )
  void getCueSchedulerService()
    .ensureLoaded()
    .then(() => {
      getCueSchedulerService().startTick()
    })
    .catch((err) => console.error('[timecode-cues] ensureLoaded failed:', err))
  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// Graceful quit: mark clean exit. Quitting flag prevents a late autosave flush
// from re-dirtying the crash-recovery index after beforeunload.
app.on('will-quit', () => {
  setAppQuitting(true)
  closeAllWorkspacePopouts({ redock: true })
  try {
    getLocalControlService().stop()
  } catch {
    // Best-effort local control teardown.
  }
  try {
    getCueSchedulerService().stopTick()
  } catch {
    // Best-effort cue scheduler teardown.
  }
  try {
    getNdiOutputService().dispose()
  } catch {
    // Best-effort NDI teardown.
  }
  void disposeEmbeddingHost().catch(() => {})
  try {
    if (getRecordingStatus().active) {
      stopRecording()
    }
  } catch {
    // Best-effort finalize so WAV headers are valid after quit mid-recording.
  }
  finishOperatorSessionSync()
  void stopRendererOrigin()
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
