import { ipcMain, dialog, screen, BrowserWindow, app } from 'electron'
import fs from 'fs/promises'
import path from 'path'
import {
  AppSettings,
  DisplayInfo,
  IpcResponse,
  ProjectMetadata,
  ProjectData,
  ProjectItem,
  ProjectSlide,
  AutosaveSnapshot,
  AutosaveWriteResult,
  AutosaveProbeResult,
  UpdateStatus,
  SlideInfo,
  TranslationBackfillStatus
} from '../shared/types'
import {
  writeAutosaveSnapshot,
  probeAutosaveRecovery,
  discardAutosaveRecovery
} from './autosaveService'
import { registerDiagnosticsHandlers } from './diagnostics'
import { log } from './diagnostics/logger'
import { loadAppConfig } from './config'
import { getAppSettings, updateAppSettings, restoreAppSettings } from './store'
import { checkForUpdates, downloadUpdate, installUpdate } from './updateManager'
import { getSqlite, closeDatabase, initDatabase } from '../db'
import {
  createAudienceWindow,
  getAudienceWindow,
  createStageWindow,
  getStageWindow,
  createStreamWindow,
  getStreamWindow,
  getMainWindow
} from './windowManager'
import {
  getAllSongs,
  getSongById,
  toggleSongFavorite,
  logSongUsage,
  getRecentSongs,
  getMostUsedSongs,
  createSong,
  updateSong,
  deleteSong,
  searchSongs
} from '../db/repositories/songRepository'
import {
  getAllSlides,
  getSlideById,
  createSlide,
  updateSlide,
  deleteSlide,
  cloneSlide
} from '../db/repositories/slideRepository'
import { importPptxPresentation, parsePptxVisualSlides } from './services/pptxService'
import {
  importPowerPoint,
  importOdp,
  saveImportedPdf,
  parseOdpFromPath,
  materializePdfPagesForAgenda,
  completePptxFromPdfPages
} from './presentationImport'
import {
  getAllMedia,
  getFolderContents,
  createFolder,
  renameFolder,
  deleteFolder,
  getSubfolders,
  getItemsInFolder,
  getRecentMedia,
  createMedia,
  deleteMedia,
  getMediaById,
  updateMedia,
  searchMedia,
  MediaFolderInfo,
  MediaInfo
} from '../db/repositories/mediaRepository'
import {
  logItemUsage,
  getRecentlyUsedMedia,
  getMostUsedMedia,
  getFavoriteMedia,
  toggleMediaFavorite,
  getRecentlyUsedSlides,
  getMostUsedSlides,
  getFavoriteSlides,
  toggleSlideFavorite,
  getSuggestedStarterSongIds
} from '../db/repositories/usageRepository'
import { processMediaFile } from '../media/ffmpegService'

import { parseBibleFile } from './bibleIO'
import {
  getInstalledBibles,
  uninstallBible,
  installBibleTranslationAsync,
  BibleTranslationInfo
} from '../db/repositories/bibleRepository'
import {
  getBooksForTranslation,
  getChaptersCount,
  getVersesCount,
  getVersesByRange,
  searchVerses,
  getFavoriteScriptures,
  addFavoriteScripture,
  deleteFavoriteScripture,
  ScriptureBookInfo,
  ScriptureVerseInfo,
  FavoriteScriptureInfo
} from '../db/repositories/scriptureRepository'
import { getBackfillStatus } from '../db/migrateCanonicalVerses'
import { scheduleCanonicalBackfill } from './canonicalBackfillDriver'
import { scheduleVerseTextDerivation } from './verseTextDerivationDriver'
function formatFilename(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0')
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const yy = String(date.getFullYear() % 100).padStart(2, '0')
  const hh = String(date.getHours()).padStart(2, '0')
  const MM = String(date.getMinutes()).padStart(2, '0')
  return `plan_${dd}-${mm}-${yy}_${hh}_${MM}.json`
}
export function isValidProjectData(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false
  const d = data as Record<string, unknown>
  const metadata = d.metadata as Record<string, unknown> | undefined
  return (
    metadata !== undefined &&
    typeof metadata.id === 'string' &&
    typeof metadata.name === 'string' &&
    Array.isArray(d.items)
  )
}

function ensureDate(val: unknown): Date {
  if (val instanceof Date) return val
  if (typeof val === 'string' || typeof val === 'number') {
    const d = new Date(val)
    if (!isNaN(d.getTime())) return d
  }
  return new Date()
}

export function registerIpcHandlers(): void {
  registerDiagnosticsHandlers()

  // Config handler (existing)
  ipcMain.handle('get-config', async () => {
    return loadAppConfig()
  })

  // --- Window Controls ---
  ipcMain.handle('window:minimize', async () => {
    const win = getMainWindow()
    if (win) win.minimize()
  })

  ipcMain.handle('window:maximize', async () => {
    const win = getMainWindow()
    if (win) {
      if (win.isMaximized()) {
        win.unmaximize()
      } else {
        win.maximize()
      }
    }
  })

  ipcMain.handle('window:close', async () => {
    const win = getMainWindow()
    if (win) win.close()
  })

  ipcMain.handle('window:isMaximized', async () => {
    const win = getMainWindow()
    return win ? win.isMaximized() : false
  })

  // --- Filesystem ---
  ipcMain.handle('fs:selectDirectory', async (): Promise<IpcResponse<string>> => {
    try {
      const result = await dialog.showOpenDialog({
        properties: ['openDirectory']
      })
      if (result.canceled || result.filePaths.length === 0) {
        return { success: false, error: { message: 'Selection canceled' } }
      }
      return { success: true, data: result.filePaths[0] }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle(
    'fs:selectFile',
    async (
      _event,
      filters?: { name: string; extensions: string[] }[]
    ): Promise<IpcResponse<string>> => {
      try {
        const result = await dialog.showOpenDialog({
          properties: ['openFile'],
          filters: filters || [{ name: 'All Files', extensions: ['*'] }]
        })
        if (result.canceled || result.filePaths.length === 0) {
          return { success: false, error: { message: 'Selection canceled' } }
        }
        return { success: true, data: result.filePaths[0] }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'fs:selectFiles',
    async (
      _event,
      filters?: { name: string; extensions: string[] }[]
    ): Promise<IpcResponse<string[]>> => {
      try {
        const result = await dialog.showOpenDialog({
          properties: ['openFile', 'multiSelections'],
          filters: filters || [{ name: 'All Files', extensions: ['*'] }]
        })
        if (result.canceled || result.filePaths.length === 0) {
          return { success: false, error: { message: 'Selection canceled' } }
        }
        return { success: true, data: result.filePaths }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'fs:selectSavePath',
    async (
      _event,
      options?: {
        title?: string
        defaultPath?: string
        filters?: { name: string; extensions: string[] }[]
      }
    ): Promise<IpcResponse<string>> => {
      try {
        const result = await dialog.showSaveDialog({
          title: options?.title,
          defaultPath: options?.defaultPath,
          filters: options?.filters || [{ name: 'All Files', extensions: ['*'] }]
        })
        if (result.canceled || !result.filePath) {
          return { success: false, error: { message: 'Selection canceled' } }
        }
        return { success: true, data: result.filePath }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  // --- Displays ---
  ipcMain.handle('display:getScreens', async (): Promise<IpcResponse<DisplayInfo[]>> => {
    try {
      const displays = screen.getAllDisplays().map((d) => ({
        id: d.id,
        label: d.label || `Display ${d.id}`,
        bounds: d.bounds,
        isPrimary: d.id === screen.getPrimaryDisplay().id
      }))
      return { success: true, data: displays }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle('display:getPrimaryScreen', async (): Promise<IpcResponse<DisplayInfo>> => {
    try {
      const display = screen.getPrimaryDisplay()
      return {
        success: true,
        data: {
          id: display.id,
          label: display.label || `Display ${display.id}`,
          bounds: display.bounds,
          isPrimary: true
        }
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  const emitDisplaysChanged = (): void => {
    const displays = screen.getAllDisplays().map((d) => ({
      id: d.id,
      label: d.label || `Display ${d.id}`,
      bounds: d.bounds,
      isPrimary: d.id === screen.getPrimaryDisplay().id
    }))
    BrowserWindow.getAllWindows().forEach((win) => {
      if (!win.isDestroyed()) {
        win.webContents.send('display:changed', displays)
      }
    })
  }

  screen.on('display-added', emitDisplaysChanged)
  screen.on('display-removed', emitDisplaysChanged)
  screen.on('display-metrics-changed', emitDisplaysChanged)

  // --- Settings ---
  ipcMain.handle('settings:get', async (): Promise<IpcResponse<AppSettings>> => {
    return {
      success: true,
      data: getAppSettings()
    }
  })

  ipcMain.handle(
    'settings:update',
    async (_event, settings: Partial<AppSettings>): Promise<IpcResponse<void>> => {
      try {
        updateAppSettings(settings)
        return { success: true }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  // --- Update Actions ---
  ipcMain.handle('app:checkForUpdates', async (): Promise<IpcResponse<UpdateStatus>> => {
    try {
      const data = await checkForUpdates()
      return { success: true, data }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle('app:downloadUpdate', async (): Promise<IpcResponse<void>> => {
    try {
      await downloadUpdate()
      return { success: true }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle('app:installUpdate', async (): Promise<IpcResponse<void>> => {
    try {
      await installUpdate()
      return { success: true }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  // --- Database ---
  ipcMain.handle(
    'db:query',
    async (_event, sql: string, params: unknown[] = []): Promise<IpcResponse<unknown[]>> => {
      try {
        const sqlite = getSqlite()
        const stmt = sqlite.prepare(sql)
        const data = stmt.all(...params)
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'db:execute',
    async (_event, sql: string, params: unknown[] = []): Promise<IpcResponse<void>> => {
      try {
        const sqlite = getSqlite()
        const stmt = sqlite.prepare(sql)
        stmt.run(...params)
        return { success: true }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  // --- Songs Module ---
  ipcMain.handle('songs:getAll', async (): Promise<IpcResponse<unknown>> => {
    try {
      const data = await getAllSongs()
      return { success: true, data }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle(
    'songs:search',
    async (_event, query: string, limit?: number): Promise<IpcResponse<unknown>> => {
      try {
        const data = await searchSongs(query, limit)
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle('songs:rebuildFts', async (): Promise<IpcResponse<{ indexed: number }>> => {
    try {
      const { rebuildSongsFts } = await import('../db/songFts')
      const data = rebuildSongsFts()
      return { success: true, data }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle('songs:getById', async (_event, id: string): Promise<IpcResponse<unknown>> => {
    try {
      const data = await getSongById(id)
      return { success: true, data }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle('songs:toggleFavorite', async (_event, id: string): Promise<IpcResponse<void>> => {
    try {
      await toggleSongFavorite(id)
      return { success: true }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle('songs:logRecentUsage', async (_event, id: string): Promise<IpcResponse<void>> => {
    try {
      await logSongUsage(id)
      return { success: true }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle(
    'songs:getRecent',
    async (_event, limit?: number): Promise<IpcResponse<unknown>> => {
      try {
        const data = await getRecentSongs(limit)
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'songs:getMostUsed',
    async (_event, limit?: number): Promise<IpcResponse<unknown>> => {
      try {
        const data = await getMostUsedSongs(limit)
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'songs:getSuggestedStarters',
    async (_event, limit?: number): Promise<IpcResponse<string[]>> => {
      try {
        const data = await getSuggestedStarterSongIds(limit ?? 5)
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'songs:create',
    async (
      _event,
      songData: Omit<Parameters<typeof createSong>[0], 'createdAt' | 'updatedAt'> & {
        createdAt: unknown
        updatedAt: unknown
      },
      tagNames: string[]
    ): Promise<IpcResponse<void>> => {
      try {
        const parsedSongData = {
          ...songData,
          createdAt: ensureDate(songData.createdAt),
          updatedAt: ensureDate(songData.updatedAt)
        }
        await createSong(parsedSongData as Parameters<typeof createSong>[0], tagNames)
        return { success: true }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'songs:update',
    async (
      _event,
      id: string,
      songData: Omit<Parameters<typeof updateSong>[1], 'updatedAt'> & { updatedAt?: unknown },
      tagNames?: string[]
    ): Promise<IpcResponse<void>> => {
      try {
        const parsedSongData = { ...songData }
        if (songData.updatedAt !== undefined) {
          parsedSongData.updatedAt = ensureDate(songData.updatedAt)
        }
        await updateSong(id, parsedSongData as Parameters<typeof updateSong>[1], tagNames)
        return { success: true }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle('songs:delete', async (_event, id: string): Promise<IpcResponse<void>> => {
    try {
      await deleteSong(id)
      return { success: true }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  // --- Slides Module ---
  ipcMain.handle('slides:getAll', async (): Promise<IpcResponse<SlideInfo[]>> => {
    try {
      const data = await getAllSlides()
      return { success: true, data }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle(
    'slides:getById',
    async (_event, id: string): Promise<IpcResponse<SlideInfo | null>> => {
      try {
        const data = await getSlideById(id)
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'slides:create',
    async (
      _event,
      slideData: Omit<SlideInfo, 'createdAt' | 'updatedAt'> & {
        createdAt: unknown
        updatedAt: unknown
      }
    ): Promise<IpcResponse<void>> => {
      try {
        const parsedSlideData = {
          ...slideData,
          createdAt: ensureDate(slideData.createdAt),
          updatedAt: ensureDate(slideData.updatedAt)
        }
        await createSlide(parsedSlideData as SlideInfo)
        return { success: true }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'slides:update',
    async (
      _event,
      id: string,
      slideData: Omit<Parameters<typeof updateSlide>[1], 'updatedAt'> & { updatedAt?: unknown }
    ): Promise<IpcResponse<void>> => {
      try {
        const parsedSlideData = { ...slideData }
        if (slideData.updatedAt !== undefined) {
          parsedSlideData.updatedAt = ensureDate(slideData.updatedAt)
        }
        await updateSlide(id, parsedSlideData as Parameters<typeof updateSlide>[1])
        return { success: true }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle('slides:delete', async (_event, id: string): Promise<IpcResponse<void>> => {
    try {
      await deleteSlide(id)
      return { success: true }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle('slides:clone', async (_event, id: string): Promise<IpcResponse<SlideInfo>> => {
    try {
      const cloned = await cloneSlide(id)
      if (!cloned) return { success: false, error: { message: 'Slide deck not found' } }
      return { success: true, data: cloned }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle(
    'slides:toggleFavorite',
    async (_event, id: string): Promise<IpcResponse<void>> => {
      try {
        await toggleSlideFavorite(id)
        return { success: true }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle('slides:logUsage', async (_event, id: string): Promise<IpcResponse<void>> => {
    try {
      await logItemUsage('slide', id)
      return { success: true }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle(
    'slides:getRecentUsed',
    async (_event, limit?: number): Promise<IpcResponse<SlideInfo[]>> => {
      try {
        const data = await getRecentlyUsedSlides(limit ?? 12)
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'slides:getMostUsed',
    async (_event, limit?: number): Promise<IpcResponse<SlideInfo[]>> => {
      try {
        const data = await getMostUsedSlides(limit ?? 12)
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'slides:getFavorites',
    async (_event, limit?: number): Promise<IpcResponse<SlideInfo[]>> => {
      try {
        const data = await getFavoriteSlides(limit ?? 50)
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'slides:importPptx',
    async (_event, filePath?: string): Promise<IpcResponse<SlideInfo>> => {
      try {
        let selectedPath = filePath
        if (!selectedPath) {
          const result = await dialog.showOpenDialog({
            title: 'Import PowerPoint Presentation',
            filters: [{ name: 'PowerPoint Presentation', extensions: ['pptx', 'ppt'] }],
            properties: ['openFile']
          })
          if (result.canceled || result.filePaths.length === 0) {
            return { success: false, error: { message: 'Import canceled' } }
          }
          selectedPath = result.filePaths[0]
        }

        const imported = await importPptxPresentation(selectedPath)
        if (imported.pendingPdfPath) {
          return {
            success: false,
            error: {
              message:
                'PowerPoint visuals need LibreOffice PDF rasterization — use Import PowerPoint from the Media library.'
            }
          }
        }
        if (!imported.deck) {
          return { success: false, error: { message: 'PPTX import produced no slide deck' } }
        }
        return { success: true, data: imported.deck }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle('slides:importPowerPoint', async () => {
    try {
      const result = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [{ name: 'PowerPoint Presentations', extensions: ['pptx', 'ppsx', 'ppt'] }]
      })
      if (result.canceled || result.filePaths.length === 0) {
        return { success: false, error: { message: 'Selection canceled' } }
      }
      const imported = await importPptxPresentation(result.filePaths[0])
      return {
        success: true,
        data: {
          deck: imported.deck,
          title: imported.title,
          slides: imported.slides,
          visualSource: imported.visualSource,
          pendingPdfPath: imported.pendingPdfPath
        }
      }
    } catch (comError: unknown) {
      console.warn('PPTX import cascade failed, falling back to OOXML parse:', comError)
      const fallback = await importPowerPoint()
      if (!fallback.success || !fallback.data) return fallback
      return {
        success: true,
        data: {
          deck: fallback.data,
          title: fallback.data.title,
          slides: [],
          visualSource: 'text-only' as const
        }
      }
    }
  })

  ipcMain.handle(
    'slides:completePptxFromPdfPages',
    async (
      _event,
      title: string,
      pages: { text: string; dataUrl: string }[],
      visualSource: 'libreoffice' = 'libreoffice'
    ) => {
      try {
        const deck = await completePptxFromPdfPages(title, pages, visualSource)
        return { success: true, data: deck }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle('slides:importOdp', async (): Promise<IpcResponse<SlideInfo>> => {
    return importOdp()
  })

  ipcMain.handle(
    'slides:saveImportedPdf',
    async (
      _event,
      title: string,
      pages: { text: string; dataUrl: string }[]
    ): Promise<IpcResponse<SlideInfo>> => {
      return saveImportedPdf(title, pages)
    }
  )

  /** Parse PPTX/PDF pages into slides for temporary Agenda items (not slides library). */
  ipcMain.handle(
    'slides:parseForAgenda',
    async (
      _event,
      filePath: string
    ): Promise<
      IpcResponse<{
        title: string
        slides: import('../shared/types').ProjectSlide[]
        importType: string
        visualSource?: 'powerpoint' | 'libreoffice' | 'pptx-glimpse' | 'text-only'
        pendingPdfPath?: string
      }>
    > => {
      try {
        const ext = path.extname(filePath).toLowerCase()
        const agendaAssetsDir = path.join(app.getPath('userData'), 'media', 'agenda_temp')
        if (ext === '.pptx' || ext === '.ppsx' || ext === '.ppt') {
          const deckId = `agenda-pptx-${Date.now()}`
          const visual = await parsePptxVisualSlides(filePath, {
            deckId,
            outputDir: path.join(agendaAssetsDir, deckId)
          })
          return {
            success: true,
            data: {
              title: visual.title,
              slides: visual.slides,
              importType: visual.importType,
              visualSource: visual.visualSource,
              pendingPdfPath: visual.pendingPdfPath
            }
          }
        }
        if (ext === '.odp') {
          const parsed = await parseOdpFromPath(filePath, {
            persistAssetsDir: agendaAssetsDir,
            deckId: `agenda-odp-${Date.now()}`
          })
          return {
            success: true,
            data: {
              title: parsed.title,
              slides: parsed.slides,
              importType: parsed.importType
            }
          }
        }
        return {
          success: false,
          error: { message: `Unsupported agenda presentation type: ${ext}` }
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'slides:materializePdfForAgenda',
    async (
      _event,
      title: string,
      pages: { text: string; dataUrl: string }[],
      options?: { importType?: string; visualSource?: string }
    ): Promise<
      IpcResponse<{
        title: string
        slides: import('../shared/types').ProjectSlide[]
        importType: string
        visualSource?: string
      }>
    > => {
      try {
        const parsed = await materializePdfPagesForAgenda(title, pages, options)
        return {
          success: true,
          data: {
            title: parsed.title,
            slides: parsed.slides,
            importType: parsed.importType,
            visualSource: parsed.visualSource
          }
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  // --- Project Save & Load ---
  ipcMain.handle(
    'project:open',
    async (_event, targetPath: string): Promise<IpcResponse<ProjectData>> => {
      try {
        const stats = await fs.stat(targetPath)
        let filePath = targetPath

        if (stats.isDirectory()) {
          const files = await fs.readdir(targetPath)
          const jsonFiles = files.filter((f) => f.endsWith('.json'))
          const validPlans: { filePath: string; mtimeMs: number; data: ProjectData }[] = []

          for (const file of jsonFiles) {
            const fullPath = path.join(targetPath, file)
            try {
              const fileStats = await fs.stat(fullPath)
              const content = await fs.readFile(fullPath, 'utf-8')
              const parsed = JSON.parse(content)
              if (isValidProjectData(parsed)) {
                validPlans.push({
                  filePath: fullPath,
                  mtimeMs: fileStats.mtimeMs,
                  data: parsed as ProjectData
                })
              }
            } catch {
              // Ignore invalid files
            }
          }

          if (validPlans.length === 0) {
            // Auto-initialize a blank plan named after the folder
            const folderName = path.basename(targetPath)
            const metadata: ProjectMetadata = {
              id: `project-${Date.now()}`,
              name: folderName,
              path: targetPath,
              lastModified: Date.now()
            }
            const data: ProjectData = {
              metadata,
              items: [],
              slidesData: {}
            }
            filePath = path.join(targetPath, `${folderName}.json`)
            await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8')
            return { success: true, data }
          } else {
            // Sort by mtimeMs descending (latest first)
            validPlans.sort((a, b) => b.mtimeMs - a.mtimeMs)
            const selectedPlan = validPlans[0]
            selectedPlan.data.metadata.path = targetPath
            return { success: true, data: selectedPlan.data }
          }
        }

        const content = await fs.readFile(filePath, 'utf-8')
        const data = JSON.parse(content) as ProjectData

        if (!isValidProjectData(data)) {
          return { success: false, error: { message: 'Invalid VersAI plan file format' } }
        }

        data.metadata.path = path.dirname(filePath)
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'project:create',
    async (
      _event,
      name: string,
      dirPath: string,
      initialItems?: ProjectItem[],
      initialSlidesData?: Record<string, ProjectSlide[]>
    ): Promise<IpcResponse<ProjectData>> => {
      try {
        await fs.mkdir(dirPath, { recursive: true })
        const metadata: ProjectMetadata = {
          id: `project-${Date.now()}`,
          name,
          path: dirPath,
          lastModified: Date.now()
        }
        const data: ProjectData = {
          metadata,
          items: initialItems || [],
          slidesData: initialSlidesData || {}
        }
        const filePath = path.join(dirPath, `${name}.json`)
        await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8')
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'project:save',
    async (
      _event,
      metadata: ProjectMetadata | null,
      items: ProjectItem[],
      slidesData: Record<string, ProjectSlide[]>
    ): Promise<IpcResponse<ProjectMetadata>> => {
      try {
        let activeMeta = metadata
        let savePath = ''

        if (!activeMeta || !activeMeta.path || !activeMeta.name) {
          // Unnamed plan! Open Save File Dialog!
          const appSettings = await getAppSettings()
          const defaultDir = appSettings.defaultLocation || app.getPath('documents')
          const defaultFilename = formatFilename(new Date())
          const defaultPath = path.join(defaultDir, defaultFilename)

          const result = await dialog.showSaveDialog({
            title: 'Save Worship Plan',
            defaultPath: defaultPath,
            filters: [{ name: 'VersAI Plan', extensions: ['json'] }]
          })

          if (result.canceled || !result.filePath) {
            return { success: false, error: { message: 'Save canceled' } }
          }

          savePath = result.filePath
          const chosenDir = path.dirname(savePath)
          const chosenName = path.basename(savePath, '.json')

          activeMeta = {
            id: `project-${Date.now()}`,
            name: chosenName,
            path: chosenDir,
            lastModified: Date.now()
          }
        } else {
          // Named plan - overwrite existing ${name}.json inside path
          savePath = path.join(activeMeta.path, `${activeMeta.name}.json`)
        }

        const timestamp = Date.now()
        const updatedMetadata: ProjectMetadata = {
          ...activeMeta,
          lastModified: timestamp
        }
        const data: ProjectData = {
          metadata: updatedMetadata,
          items,
          slidesData
        }

        await fs.mkdir(updatedMetadata.path, { recursive: true })
        await fs.writeFile(savePath, JSON.stringify(data, null, 2), 'utf-8')
        console.log(`Saved plan to ${savePath}`)
        return { success: true, data: updatedMetadata }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'project:autosave',
    async (_event, snapshot: AutosaveSnapshot): Promise<IpcResponse<AutosaveWriteResult>> => {
      try {
        if (!snapshot || snapshot.version !== 1) {
          return { success: false, error: { message: 'Invalid autosave snapshot' } }
        }
        const data = await writeAutosaveSnapshot({
          ...snapshot,
          savedAt: snapshot.savedAt || Date.now()
        })
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        void log.error('files', 'Autosave write failed', { message })
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle('project:autosave:probe', async (): Promise<IpcResponse<AutosaveProbeResult>> => {
    try {
      const data = await probeAutosaveRecovery()
      return { success: true, data }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle('project:autosave:discard', async (): Promise<IpcResponse<void>> => {
    try {
      await discardAutosaveRecovery()
      return { success: true }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  // --- Filesystem Helpers ---
  ipcMain.handle('fs:readFile', async (_event, path: string): Promise<IpcResponse<string>> => {
    try {
      const content = await fs.readFile(path, 'utf-8')
      return { success: true, data: content }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle(
    'fs:writeFile',
    async (_event, path: string, content: string): Promise<IpcResponse<void>> => {
      try {
        await fs.writeFile(path, content, 'utf-8')
        return { success: true }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'fs:readFileBuffer',
    async (_event, path: string): Promise<IpcResponse<Uint8Array>> => {
      try {
        const buffer = await fs.readFile(path)
        return { success: true, data: new Uint8Array(buffer) }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  // --- Backup & Restore ---
  ipcMain.handle('app:exportBackup', async (): Promise<IpcResponse<void>> => {
    try {
      const result = await dialog.showSaveDialog({
        title: 'Export VersAI Backup',
        defaultPath: 'versai-backup.versai',
        filters: [{ name: 'VersAI Backup', extensions: ['versai'] }]
      })

      if (result.canceled || !result.filePath) {
        return { success: false, error: { message: 'Canceled' } }
      }

      // Read database file
      const dbPath = path.join(app.getPath('userData'), 'database.db')
      let dbBuffer: Buffer
      try {
        dbBuffer = await fs.readFile(dbPath)
      } catch {
        dbBuffer = Buffer.alloc(0) // If database file doesn't exist yet
      }

      // Prepare backup payload
      const backupPayload = {
        version: 1,
        exportedAt: Date.now(),
        database: dbBuffer.toString('base64'),
        settings: getAppSettings()
      }

      await fs.writeFile(result.filePath, JSON.stringify(backupPayload, null, 2), 'utf-8')
      return { success: true }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle('app:importBackup', async (): Promise<IpcResponse<void>> => {
    try {
      const result = await dialog.showOpenDialog({
        title: 'Import VersAI Backup',
        filters: [{ name: 'VersAI Backup', extensions: ['versai'] }],
        properties: ['openFile']
      })

      if (result.canceled || result.filePaths.length === 0) {
        return { success: false, error: { message: 'Canceled' } }
      }

      const backupPath = result.filePaths[0]
      const fileContent = await fs.readFile(backupPath, 'utf-8')
      const backupPayload = JSON.parse(fileContent)

      // Validation
      if (
        !backupPayload.version ||
        backupPayload.database === undefined ||
        !backupPayload.settings
      ) {
        return { success: false, error: { message: 'Invalid backup file format' } }
      }

      // 1. Close active database connection to unlock file
      closeDatabase()

      // 2. Overwrite database file
      const dbPath = path.join(app.getPath('userData'), 'database.db')
      const dbBuffer = Buffer.from(backupPayload.database, 'base64')
      await fs.writeFile(dbPath, dbBuffer)

      // 3. Restore settings in store
      restoreAppSettings(backupPayload.settings)

      // 4. Re-open database
      initDatabase()

      // 5. Reload focused window to apply settings and database changes
      const focusedWindow = BrowserWindow.getFocusedWindow()
      if (focusedWindow) {
        focusedWindow.reload()
      } else {
        app.relaunch()
        app.exit(0)
      }

      return { success: true }
    } catch (error: unknown) {
      // Ensure database is at least re-initialized in case of errors
      try {
        initDatabase()
      } catch {
        // Fallback: ignore re-initialization error if already active
      }
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  // --- Bible Module Loader ---
  ipcMain.handle(
    'bible:install',
    async (
      _event,
      taskId: string
    ): Promise<IpcResponse<{ taskId: string; translationId: string; name: string }>> => {
      try {
        const result = await dialog.showOpenDialog({
          title: 'Install Bible Translation',
          filters: [
            { name: 'Bible Translations', extensions: ['xml', 'usx', 'osis', 'usfm', 'txt'] }
          ],
          properties: ['openFile']
        })

        if (result.canceled || result.filePaths.length === 0) {
          return { success: false, error: { message: 'Canceled' } }
        }

        const filePath = result.filePaths[0]
        const fileContent = await fs.readFile(filePath, 'utf-8')
        const fileName = path.basename(filePath)

        const parsed = parseBibleFile(fileContent, fileName)
        const fileNameWithoutExt = path.basename(filePath, path.extname(filePath))
        let translationId = parsed.translationAbbreviation
          ? parsed.translationAbbreviation.replace(/[^a-z0-9]/gi, '').toUpperCase()
          : ''
        if (!translationId || translationId.length < 2) {
          const nameParts = fileNameWithoutExt.split(/[\s_-]+/)
          translationId = nameParts[0].replace(/[^a-z0-9]/gi, '').toUpperCase()
          if (!translationId || translationId.length < 2) {
            translationId = fileNameWithoutExt
              .replace(/[^a-z0-9]/gi, '')
              .substring(0, 8)
              .toUpperCase()
          }
        }
        const name = parsed.translationName
        const finalTaskId =
          taskId || `install-task-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`

        // Start asynchronous insert loop in background (non-blocking)
        installBibleTranslationAsync(
          translationId,
          name,
          parsed.language,
          parsed.languageTag,
          parsed.verses,
          (progress) => {
            const win = getMainWindow()
            if (win) {
              win.webContents.send('bible:install-progress', {
                taskId: finalTaskId,
                translationId,
                name,
                progress,
                status: progress === 100 ? 'completed' : 'installing'
              })
            }
          }
        )
          .then(() => {
            scheduleCanonicalBackfill()
            scheduleVerseTextDerivation()
          })
          .catch((err) => {
            const win = getMainWindow()
            if (win) {
              win.webContents.send('bible:install-progress', {
                taskId: finalTaskId,
                translationId,
                name,
                progress: 0,
                status: 'failed',
                error: err instanceof Error ? err.message : String(err)
              })
            }
          })

        return { success: true, data: { taskId: finalTaskId, translationId, name } }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle('bible:getInstalled', async (): Promise<IpcResponse<BibleTranslationInfo[]>> => {
    try {
      const bibles = await getInstalledBibles()
      return { success: true, data: bibles }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle(
    'bible:uninstall',
    async (_event, translationId: string): Promise<IpcResponse<void>> => {
      try {
        await uninstallBible(translationId)
        return { success: true }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'bible:getBooks',
    async (_event, translationId: string): Promise<IpcResponse<ScriptureBookInfo[]>> => {
      try {
        const books = await getBooksForTranslation(translationId)
        return { success: true, data: books }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'bible:getChaptersCount',
    async (_event, translationId: string, bookNumber: number): Promise<IpcResponse<number>> => {
      try {
        const count = await getChaptersCount(translationId, bookNumber)
        return { success: true, data: count }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'bible:getVersesCount',
    async (
      _event,
      translationId: string,
      bookNumber: number,
      chapter: number
    ): Promise<IpcResponse<number>> => {
      try {
        const count = await getVersesCount(translationId, bookNumber, chapter)
        return { success: true, data: count }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'bible:getVersesByRange',
    async (
      _event,
      translationId: string,
      bookNumber: number,
      chapter: number,
      start?: number | null,
      end?: number | null
    ): Promise<IpcResponse<ScriptureVerseInfo[]>> => {
      try {
        const verses = await getVersesByRange(translationId, bookNumber, chapter, start, end)
        return { success: true, data: verses }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'bible:search',
    async (
      _event,
      translationId: string,
      query: string,
      limit?: number
    ): Promise<IpcResponse<ScriptureVerseInfo[]>> => {
      try {
        const results = await searchVerses(translationId, query, limit)
        return { success: true, data: results }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle('bible:getFavorites', async (): Promise<IpcResponse<FavoriteScriptureInfo[]>> => {
    try {
      const favorites = await getFavoriteScriptures()
      return { success: true, data: favorites }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle(
    'bible:addFavorite',
    async (
      _event,
      bookNumber: number,
      bookName: string,
      chapter: number,
      verseStart: number,
      verseEnd: number
    ): Promise<IpcResponse<FavoriteScriptureInfo>> => {
      try {
        const favorite = await addFavoriteScripture(
          bookNumber,
          bookName,
          chapter,
          verseStart,
          verseEnd
        )
        return { success: true, data: favorite }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle('bible:deleteFavorite', async (_event, id: string): Promise<IpcResponse<void>> => {
    try {
      await deleteFavoriteScripture(id)
      return { success: true }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle(
    'canonical:getBackfillStatus',
    async (): Promise<IpcResponse<TranslationBackfillStatus[]>> => {
      try {
        const status = getBackfillStatus()
        return { success: true, data: status }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  // ==========================================
  // MEDIA LIBRARY IPC HANDLERS
  // ==========================================

  ipcMain.handle(
    'media:getCategoryContents',
    async (
      _event,
      mediaType: 'image' | 'video' | 'audio' | 'background',
      folderId: string | null
    ): Promise<IpcResponse<{ folders: MediaFolderInfo[]; items: MediaInfo[] }>> => {
      try {
        const data = await getFolderContents(mediaType, folderId)
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'media:createFolder',
    async (
      _event,
      name: string,
      mediaType: 'image' | 'video' | 'audio' | 'background',
      parentId: string | null
    ): Promise<IpcResponse<MediaFolderInfo>> => {
      try {
        const id = `folder-${mediaType}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
        const folderData: MediaFolderInfo = {
          id,
          name,
          parentId,
          mediaType,
          createdAt: new Date(),
          updatedAt: new Date()
        }
        await createFolder(folderData)
        return { success: true, data: folderData }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle('media:deleteFolder', async (_event, id: string): Promise<IpcResponse<void>> => {
    try {
      await deleteFolderRecursive(id)
      return { success: true }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle(
    'media:renameFolder',
    async (_event, id: string, name: string): Promise<IpcResponse<void>> => {
      try {
        await renameFolder(id, name)
        return { success: true }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'media:importFiles',
    async (
      _event,
      mediaType: 'image' | 'video' | 'audio' | 'background',
      folderId: string | null
    ): Promise<IpcResponse<MediaInfo[]>> => {
      try {
        const filters: { name: string; extensions: string[] }[] = []
        if (mediaType === 'image') {
          filters.push({ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] })
        } else if (mediaType === 'video') {
          filters.push({ name: 'Videos', extensions: ['mp4', 'webm', 'mkv', 'avi', 'mov'] })
        } else if (mediaType === 'audio') {
          filters.push({ name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'm4a'] })
        } else if (mediaType === 'background') {
          filters.push({
            name: 'Motion Backgrounds',
            extensions: ['mp4', 'webm', 'mov', 'png', 'jpg', 'jpeg']
          })
        }

        const mainWin = getMainWindow()
        const result = await dialog.showOpenDialog(mainWin!, {
          properties: ['openFile', 'multiSelections'],
          filters
        })

        if (result.canceled || result.filePaths.length === 0) {
          return { success: true, data: [] }
        }

        const outputDir = path.join(app.getPath('userData'), 'media', 'uploads')
        const thumbnailDir = path.join(app.getPath('userData'), 'media', 'thumbnails')
        await fs.mkdir(outputDir, { recursive: true })
        await fs.mkdir(thumbnailDir, { recursive: true })

        const total = result.filePaths.length
        const importedItems: MediaInfo[] = []

        for (let i = 0; i < total; i++) {
          const filePath = result.filePaths[i]
          const ext = path.extname(filePath)
          const baseName = path.basename(filePath, ext)
          const id = `media-${mediaType}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
          const localFileName = `${id}${ext}`
          const localFilePath = path.join(outputDir, localFileName)

          // Emit progress: copying
          const progressPct = Math.round(((i + 0.3) / total) * 100)
          mainWin?.webContents.send('media:importProgress', {
            current: i + 1,
            total,
            fileName: baseName,
            phase: 'copying',
            progress: progressPct
          })

          await fs.copyFile(filePath, localFilePath)

          // Emit progress: processing metadata
          mainWin?.webContents.send('media:importProgress', {
            current: i + 1,
            total,
            fileName: baseName,
            phase: 'processing',
            progress: Math.round(((i + 0.7) / total) * 100)
          })

          // Run FFmpeg probe + thumbnail generation (gracefully degrades on failure)
          const { metadata, thumbnailPath } = await processMediaFile(
            localFilePath,
            mediaType,
            thumbnailDir,
            id
          )

          const mediaData: MediaInfo = {
            id,
            title: baseName,
            filePath: localFilePath,
            mediaType,
            folderId,
            thumbnailPath: thumbnailPath ?? null,
            duration: metadata.duration,
            width: metadata.width,
            height: metadata.height,
            loop: mediaType === 'background' ? 1 : 0,
            preload: 'auto',
            createdAt: new Date(),
            updatedAt: new Date()
          }

          await createMedia(mediaData)
          importedItems.push(mediaData)

          // Emit progress: done this file
          mainWin?.webContents.send('media:importProgress', {
            current: i + 1,
            total,
            fileName: baseName,
            phase: 'done',
            progress: Math.round(((i + 1) / total) * 100)
          })
        }

        // Signal completion
        mainWin?.webContents.send('media:importProgress', {
          current: total,
          total,
          fileName: '',
          phase: 'complete',
          progress: 100
        })

        return { success: true, data: importedItems }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        void log.error('media', 'Media importFiles failed', { message, mediaType })
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'media:importFromPaths',
    async (
      _event,
      filePaths: string[],
      targetMediaType?: 'image' | 'video' | 'audio' | 'background',
      folderId: string | null = null
    ): Promise<IpcResponse<MediaInfo[]>> => {
      try {
        if (!filePaths || filePaths.length === 0) {
          return { success: true, data: [] }
        }

        const outputDir = path.join(app.getPath('userData'), 'media', 'uploads')
        const thumbnailDir = path.join(app.getPath('userData'), 'media', 'thumbnails')
        await fs.mkdir(outputDir, { recursive: true })
        await fs.mkdir(thumbnailDir, { recursive: true })

        const total = filePaths.length
        const importedItems: MediaInfo[] = []
        const mainWin = getMainWindow()

        for (let i = 0; i < total; i++) {
          const filePath = filePaths[i]
          try {
            const stat = await fs.stat(filePath)
            if (!stat.isFile()) continue
          } catch {
            continue
          }

          const ext = path.extname(filePath).toLowerCase()
          const baseName = path.basename(filePath, ext)

          let mediaType: 'image' | 'video' | 'audio' | 'background'
          if (targetMediaType) {
            mediaType = targetMediaType
          } else {
            if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp'].includes(ext)) {
              mediaType = 'image'
            } else if (['.mp3', '.wav', '.ogg', '.m4a'].includes(ext)) {
              mediaType = 'audio'
            } else {
              mediaType = 'video'
            }
          }

          const id = `media-${mediaType}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
          const localFileName = `${id}${ext}`
          const localFilePath = path.join(outputDir, localFileName)

          mainWin?.webContents.send('media:importProgress', {
            current: i + 1,
            total,
            fileName: baseName,
            phase: 'copying',
            progress: Math.round(((i + 0.3) / total) * 100)
          })

          await fs.copyFile(filePath, localFilePath)

          mainWin?.webContents.send('media:importProgress', {
            current: i + 1,
            total,
            fileName: baseName,
            phase: 'processing',
            progress: Math.round(((i + 0.7) / total) * 100)
          })

          const { metadata, thumbnailPath } = await processMediaFile(
            localFilePath,
            mediaType,
            thumbnailDir,
            id
          )

          const mediaData: MediaInfo = {
            id,
            title: baseName,
            filePath: localFilePath,
            mediaType,
            folderId: folderId ?? null,
            thumbnailPath: thumbnailPath ?? null,
            duration: metadata.duration,
            width: metadata.width,
            height: metadata.height,
            loop: mediaType === 'background' ? 1 : 0,
            preload: 'auto',
            createdAt: new Date(),
            updatedAt: new Date()
          }

          await createMedia(mediaData)
          importedItems.push(mediaData)

          mainWin?.webContents.send('media:importProgress', {
            current: i + 1,
            total,
            fileName: baseName,
            phase: 'done',
            progress: Math.round(((i + 1) / total) * 100)
          })
        }

        mainWin?.webContents.send('media:importProgress', {
          current: total,
          total,
          fileName: '',
          phase: 'complete',
          progress: 100
        })

        return { success: true, data: importedItems }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        void log.error('media', 'Media importFromPaths failed', { message })
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle('media:deleteItem', async (_event, id: string): Promise<IpcResponse<void>> => {
    try {
      const mediaItem = await getMediaById(id)
      if (mediaItem) {
        // Delete primary file
        try {
          await fs.unlink(mediaItem.filePath)
        } catch (e) {
          console.warn(`Failed to delete physical file ${mediaItem.filePath}:`, e)
        }
        // Delete thumbnail if it exists
        if (mediaItem.thumbnailPath) {
          try {
            await fs.unlink(mediaItem.thumbnailPath)
          } catch (e) {
            console.warn(`Failed to delete thumbnail ${mediaItem.thumbnailPath}:`, e)
          }
        }
        await deleteMedia(id)
      }
      return { success: true }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle(
    'media:renameItem',
    async (_event, id: string, title: string): Promise<IpcResponse<void>> => {
      try {
        await updateMedia(id, { title })
        return { success: true }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'media:updateOptions',
    async (
      _event,
      id: string,
      loop: boolean,
      preload: 'auto' | 'metadata' | 'none'
    ): Promise<IpcResponse<void>> => {
      try {
        await updateMedia(id, {
          loop: loop ? 1 : 0,
          preload
        })
        return { success: true }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'media:getRecent',
    async (_event, limit: number): Promise<IpcResponse<MediaInfo[]>> => {
      try {
        const data = await getRecentMedia(limit)
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'media:search',
    async (_event, query: string, limit?: number): Promise<IpcResponse<MediaInfo[]>> => {
      try {
        const data = await searchMedia(query, limit ?? 20)
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle('media:toggleFavorite', async (_event, id: string): Promise<IpcResponse<void>> => {
    try {
      await toggleMediaFavorite(id)
      return { success: true }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle('media:logUsage', async (_event, id: string): Promise<IpcResponse<void>> => {
    try {
      await logItemUsage('media', id)
      return { success: true }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle(
    'media:getRecentUsed',
    async (_event, limit?: number): Promise<IpcResponse<MediaInfo[]>> => {
      try {
        const data = await getRecentlyUsedMedia(limit ?? 12)
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'media:getMostUsed',
    async (_event, limit?: number): Promise<IpcResponse<MediaInfo[]>> => {
      try {
        const data = await getMostUsedMedia(limit ?? 12)
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'media:getFavorites',
    async (_event, limit?: number): Promise<IpcResponse<MediaInfo[]>> => {
      try {
        const data = await getFavoriteMedia(limit ?? 50)
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  // Reprocess metadata + thumbnail for an existing media item (e.g. imported before vrs-050)
  ipcMain.handle(
    'media:reprocessMetadata',
    async (_event, id: string): Promise<IpcResponse<MediaInfo>> => {
      try {
        const mediaItem = await getMediaById(id)
        if (!mediaItem) {
          return { success: false, error: { message: 'Media item not found' } }
        }

        const thumbnailDir = path.join(app.getPath('userData'), 'media', 'thumbnails')
        await fs.mkdir(thumbnailDir, { recursive: true })

        const { metadata, thumbnailPath } = await processMediaFile(
          mediaItem.filePath,
          mediaItem.mediaType as 'image' | 'video' | 'audio' | 'background',
          thumbnailDir,
          id
        )

        await updateMedia(id, {
          thumbnailPath: thumbnailPath ?? mediaItem.thumbnailPath,
          duration: metadata.duration,
          width: metadata.width,
          height: metadata.height,
          updatedAt: new Date()
        })

        const updated = await getMediaById(id)
        return { success: true, data: updated as MediaInfo }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'media:reprocessMissingThumbnails',
    async (): Promise<IpcResponse<{ reprocessedCount: number }>> => {
      try {
        const allMedia = await getAllMedia()
        const itemsToProcess = allMedia.filter(
          (m) =>
            (m.mediaType === 'video' || m.mediaType === 'background' || m.mediaType === 'image') &&
            (!m.thumbnailPath || m.duration === null || m.width === null)
        )

        if (itemsToProcess.length === 0) {
          return { success: true, data: { reprocessedCount: 0 } }
        }

        const thumbnailDir = path.join(app.getPath('userData'), 'media', 'thumbnails')
        await fs.mkdir(thumbnailDir, { recursive: true })

        let reprocessedCount = 0
        for (const item of itemsToProcess) {
          try {
            await fs.access(item.filePath)
            const { metadata, thumbnailPath } = await processMediaFile(
              item.filePath,
              item.mediaType as 'image' | 'video' | 'audio' | 'background',
              thumbnailDir,
              item.id
            )

            await updateMedia(item.id, {
              thumbnailPath: thumbnailPath ?? item.thumbnailPath,
              duration: metadata.duration ?? item.duration,
              width: metadata.width ?? item.width,
              height: metadata.height ?? item.height,
              updatedAt: new Date()
            })
            reprocessedCount++
          } catch (e) {
            console.warn(`Failed to reprocess metadata for media item ${item.id}:`, e)
          }
        }

        return { success: true, data: { reprocessedCount } }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle('media:checkMissing', async (): Promise<IpcResponse<{ missingIds: string[] }>> => {
    try {
      const allMedia = await getAllMedia()
      const missingIds: string[] = []
      for (const item of allMedia) {
        try {
          await fs.access(item.filePath)
        } catch {
          missingIds.push(item.id)
        }
      }
      return { success: true, data: { missingIds } }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle(
    'media:relinkFile',
    async (_event, id: string, newPath: string): Promise<IpcResponse<MediaInfo>> => {
      try {
        const mediaItem = await getMediaById(id)
        if (!mediaItem) {
          return { success: false, error: { message: 'Media item not found' } }
        }
        try {
          await fs.access(newPath)
        } catch {
          return { success: false, error: { message: 'Selected file does not exist on disk' } }
        }

        const thumbnailDir = path.join(app.getPath('userData'), 'media', 'thumbnails')
        await fs.mkdir(thumbnailDir, { recursive: true })

        const { metadata, thumbnailPath } = await processMediaFile(
          newPath,
          mediaItem.mediaType as 'image' | 'video' | 'audio' | 'background',
          thumbnailDir,
          id
        )

        await updateMedia(id, {
          filePath: newPath,
          thumbnailPath: thumbnailPath ?? mediaItem.thumbnailPath,
          duration: metadata.duration,
          width: metadata.width,
          height: metadata.height,
          updatedAt: new Date()
        })

        const updated = await getMediaById(id)
        return { success: true, data: updated as MediaInfo }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'media:autoRelinkFolder',
    async (_event, folderPath?: string): Promise<IpcResponse<{ relinkedCount: number }>> => {
      try {
        let targetDir = folderPath
        if (!targetDir) {
          const result = await dialog.showOpenDialog({
            properties: ['openDirectory'],
            title: 'Select Directory to Search for Missing Media'
          })
          if (result.canceled || result.filePaths.length === 0) {
            return { success: true, data: { relinkedCount: 0 } }
          }
          targetDir = result.filePaths[0]
        }

        const allMedia = await getAllMedia()
        const missingItems: MediaInfo[] = []
        for (const item of allMedia) {
          try {
            await fs.access(item.filePath)
          } catch {
            missingItems.push(item)
          }
        }

        if (missingItems.length === 0) {
          return { success: true, data: { relinkedCount: 0 } }
        }

        const fileMap = new Map<string, string>()
        async function scanDir(dir: string): Promise<void> {
          try {
            const entries = await fs.readdir(dir, { withFileTypes: true })
            for (const entry of entries) {
              const fullPath = path.join(dir, entry.name)
              if (entry.isDirectory()) {
                await scanDir(fullPath)
              } else if (entry.isFile()) {
                fileMap.set(entry.name.toLowerCase(), fullPath)
              }
            }
          } catch (e) {
            console.warn(`Failed to read directory ${dir}:`, e)
          }
        }

        await scanDir(targetDir)

        let relinkedCount = 0
        const thumbnailDir = path.join(app.getPath('userData'), 'media', 'thumbnails')
        await fs.mkdir(thumbnailDir, { recursive: true })

        for (const item of missingItems) {
          const baseName = path.basename(item.filePath).toLowerCase()
          const matchedPath = fileMap.get(baseName)
          if (matchedPath) {
            const { metadata, thumbnailPath } = await processMediaFile(
              matchedPath,
              item.mediaType as 'image' | 'video' | 'audio' | 'background',
              thumbnailDir,
              item.id
            )
            await updateMedia(item.id, {
              filePath: matchedPath,
              thumbnailPath: thumbnailPath ?? item.thumbnailPath,
              duration: metadata.duration,
              width: metadata.width,
              height: metadata.height,
              updatedAt: new Date()
            })
            relinkedCount++
          }
        }

        return { success: true, data: { relinkedCount } }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.on('audience:sync-payload', (_event, payload) => {
    const audienceWindow = getAudienceWindow()
    if (audienceWindow && !audienceWindow.isDestroyed()) {
      audienceWindow.webContents.send('audience:sync-payload', payload)
    }
  })

  ipcMain.handle(
    'audience:open',
    async (_event, displayId?: number, options?: { fullscreen?: boolean }) => {
      createAudienceWindow(displayId, options)
    }
  )

  ipcMain.handle('audience:close', async () => {
    const audienceWindow = getAudienceWindow()
    if (audienceWindow && !audienceWindow.isDestroyed()) {
      audienceWindow.close()
    }
  })

  // --- Stage Window ---
  ipcMain.on('stage:sync-payload', (_event, payload) => {
    const stageWindow = getStageWindow()
    if (stageWindow && !stageWindow.isDestroyed()) {
      stageWindow.webContents.send('stage:sync-payload', payload)
    }
  })

  ipcMain.handle('stage:open', async (_event, displayId?: number) => {
    createStageWindow(displayId)
  })

  ipcMain.handle('stage:close', async () => {
    const stageWindow = getStageWindow()
    if (stageWindow && !stageWindow.isDestroyed()) {
      stageWindow.close()
    }
  })

  // --- Stream Window ---
  ipcMain.on('stream:sync-payload', (_event, payload) => {
    const streamWindow = getStreamWindow()
    if (streamWindow && !streamWindow.isDestroyed()) {
      streamWindow.webContents.send('stream:sync-payload', payload)
    }
  })

  ipcMain.handle(
    'stream:open',
    async (_event, displayId?: number, options?: { transparent?: boolean }) => {
      createStreamWindow(displayId, options)
    }
  )

  ipcMain.handle('stream:close', async () => {
    const streamWindow = getStreamWindow()
    if (streamWindow && !streamWindow.isDestroyed()) {
      streamWindow.close()
    }
  })
}

async function deleteFolderRecursive(folderId: string): Promise<void> {
  const items = await getItemsInFolder(folderId)
  for (const item of items) {
    try {
      await fs.unlink(item.filePath)
    } catch (e) {
      console.warn(`Failed to delete file ${item.filePath} in recursive folder deletion:`, e)
    }
    await deleteMedia(item.id)
  }

  const subfolders = await getSubfolders(folderId)
  for (const sub of subfolders) {
    await deleteFolderRecursive(sub.id)
  }

  await deleteFolder(folderId)
}
