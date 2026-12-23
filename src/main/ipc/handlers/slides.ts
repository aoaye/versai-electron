import { ipcMain, dialog, app } from 'electron'
import path from 'path'
import { z } from 'zod'
import type { SlideInfo, SlideUpdate, IpcResponse } from '../../../shared/types'
import {
  getAllSlides,
  getSlideById,
  createSlide,
  updateSlide,
  deleteSlide,
  cloneSlide
} from '../../../db/repositories/slideRepository'
import {
  getRecentlyUsedSlides,
  getMostUsedSlides,
  getFavoriteSlides,
  toggleSlideFavorite,
  logItemUsage
} from '../../../db/repositories/usageRepository'
import { importPptxPresentation, parsePptxVisualSlides } from '../../services/pptxService'
import {
  importPowerPoint,
  importOdp,
  saveImportedPdf,
  parseOdpFromPath,
  materializePdfPagesForAgenda,
  completePptxFromPdfPages
} from '../../presentationImport'
import { wrapHandler } from '../wrapHandler'
import { idSchema, pathSchema } from '../schemas'
import { ensureDate } from '../utils'

export function registerSlideHandlers(): void {
  ipcMain.handle(
    'slides:getAll',
    wrapHandler(async (): Promise<SlideInfo[]> => getAllSlides())
  )

  ipcMain.handle(
    'slides:getById',
    wrapHandler(async (id: string) => getSlideById(id), z.tuple([idSchema]))
  )

  ipcMain.handle(
    'slides:create',
    wrapHandler(
      async (
        slideData: Omit<SlideInfo, 'createdAt' | 'updatedAt'> & {
          createdAt: unknown
          updatedAt: unknown
        }
      ) => {
        const parsedSlideData = {
          ...slideData,
          createdAt: ensureDate(slideData.createdAt),
          updatedAt: ensureDate(slideData.updatedAt)
        }
        await createSlide(parsedSlideData as SlideInfo)
      }
    )
  )

  ipcMain.handle(
    'slides:update',
    wrapHandler(
      async (id: string, changes: SlideUpdate): Promise<IpcResponse<SlideInfo>> => {
        const saved = await updateSlide(id, changes)
        if (!saved)
          return {
            success: false,
            error: {
              code: 'DECK_CONFLICT',
              message:
                'This deck changed elsewhere or was deleted. Review the latest version before saving again.'
            }
          }
        return { success: true, data: saved }
      },
      z.tuple([
        idSchema,
        z
          .object({
            expectedUpdatedAtMs: z
              .number()
              .int()
              .nonnegative()
              .max(8640000000000000 - 1000)
              .multipleOf(1000),
            title: z.string().trim().min(1).optional(),
            content: z.string().min(1)
          })
          .strict()
      ])
    )
  )

  ipcMain.handle(
    'slides:delete',
    wrapHandler(async (id: string) => deleteSlide(id), z.tuple([idSchema]))
  )

  ipcMain.handle(
    'slides:clone',
    wrapHandler(
      async (id: string) => {
        const cloned = await cloneSlide(id)
        if (!cloned) return { success: false, error: { message: 'Slide deck not found' } }
        return cloned
      },
      z.tuple([idSchema])
    )
  )

  ipcMain.handle(
    'slides:toggleFavorite',
    wrapHandler(async (id: string) => toggleSlideFavorite(id), z.tuple([idSchema]))
  )

  ipcMain.handle(
    'slides:logUsage',
    wrapHandler(async (id: string) => logItemUsage('slide', id), z.tuple([idSchema]))
  )

  ipcMain.handle(
    'slides:getRecentUsed',
    wrapHandler(async (limit?: number) => getRecentlyUsedSlides(limit ?? 12))
  )

  ipcMain.handle(
    'slides:getMostUsed',
    wrapHandler(async (limit?: number) => getMostUsedSlides(limit ?? 12))
  )

  ipcMain.handle(
    'slides:getFavorites',
    wrapHandler(async (limit?: number) => getFavoriteSlides(limit ?? 50))
  )

  ipcMain.handle(
    'slides:importPptx',
    wrapHandler(
      async (filePath?: string) => {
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
        return imported.deck
      },
      z.tuple([pathSchema.optional()])
    )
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
    wrapHandler(
      async (
        title: string,
        pages: { text: string; dataUrl: string }[],
        visualSource: 'libreoffice' = 'libreoffice'
      ) => completePptxFromPdfPages(title, pages, visualSource)
    )
  )

  ipcMain.handle(
    'slides:importOdp',
    wrapHandler(async () => importOdp())
  )

  ipcMain.handle(
    'slides:saveImportedPdf',
    wrapHandler(async (title: string, pages: { text: string; dataUrl: string }[]) =>
      saveImportedPdf(title, pages)
    )
  )

  ipcMain.handle(
    'slides:parseForAgenda',
    wrapHandler(
      async (filePath: string) => {
        const ext = path.extname(filePath).toLowerCase()
        const agendaAssetsDir = path.join(app.getPath('userData'), 'media', 'agenda_temp')
        if (ext === '.pptx' || ext === '.ppsx' || ext === '.ppt') {
          const deckId = `agenda-pptx-${Date.now()}`
          const visual = await parsePptxVisualSlides(filePath, {
            deckId,
            outputDir: path.join(agendaAssetsDir, deckId)
          })
          return {
            title: visual.title,
            slides: visual.slides,
            importType: visual.importType,
            visualSource: visual.visualSource,
            pendingPdfPath: visual.pendingPdfPath
          }
        }
        if (ext === '.odp') {
          const parsed = await parseOdpFromPath(filePath, {
            persistAssetsDir: agendaAssetsDir,
            deckId: `agenda-odp-${Date.now()}`
          })
          return {
            title: parsed.title,
            slides: parsed.slides,
            importType: parsed.importType
          }
        }
        return {
          success: false,
          error: { message: `Unsupported agenda presentation type: ${ext}` }
        }
      },
      z.tuple([pathSchema])
    )
  )

  ipcMain.handle(
    'slides:materializePdfForAgenda',
    wrapHandler(
      async (
        title: string,
        pages: { text: string; dataUrl: string }[],
        options?: { importType?: string; visualSource?: string }
      ) => {
        const parsed = await materializePdfPagesForAgenda(title, pages, options)
        return {
          title: parsed.title,
          slides: parsed.slides,
          importType: parsed.importType,
          visualSource: parsed.visualSource
        }
      }
    )
  )
}
