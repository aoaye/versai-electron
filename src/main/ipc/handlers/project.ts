import { parseLibrarySongIdFromAgendaItemId } from '../../../shared/songIdentity'
import { checkFiles } from '../../servicePackage/checkFiles'
import { registerServiceExport } from '../../servicePackage/handlers'
import { randomUUID } from 'node:crypto'
import { saveRevision, listRevisions, previewRevision } from '../../planCheckpoints'
import { isValidProjectData } from '../../planValidation'
import { ipcMain, dialog, app } from 'electron'
import fs from 'fs/promises'
import { writeTextFile } from '../../writeTextFile'
import path from 'path'
import { z } from 'zod'
import type {
  ProjectMetadata,
  ProjectData,
  ProjectItem,
  ProjectSlide,
  AutosaveSnapshot,
  AutosaveProbeResult
} from '../../../shared/types'
import {
  writeAutosaveSnapshot,
  probeAutosaveRecovery,
  discardAutosaveRecovery
} from '../../autosaveService'
import { log } from '../../diagnostics/logger'
import { getAppSettings } from '../../store'
import { wrapHandler } from '../wrapHandler'
import { pathSchema } from '../schemas'

function formatFilename(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0')
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const yy = String(date.getFullYear() % 100).padStart(2, '0')
  const hh = String(date.getHours()).padStart(2, '0')
  const MM = String(date.getMinutes()).padStart(2, '0')
  return `plan_${dd}-${mm}-${yy}_${hh}_${MM}.json`
}

export { isValidProjectData } from '../../planValidation'

async function createPlanFile(filePath: string, data: ProjectData): Promise<void> {
  if (!isValidProjectData(data)) throw new Error('Invalid plan contents.')
  try {
    await fs.writeFile(filePath, JSON.stringify(data, null, 2), {
      flag: 'wx',
      encoding: 'utf8',
      flush: true
    })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST')
      throw new Error(
        'A file with this plan name already exists. Open the existing plan or choose another name.'
      )
    throw error
  }
}

async function readPlan(filePath: string): Promise<ProjectData> {
  const parsed = JSON.parse(
    (await fs.readFile(filePath, 'utf8')).replace(/^\uFEFF/, '')
  ) as ProjectData
  if (!isValidProjectData(parsed)) throw new Error('Invalid VersAI plan file format')
  // Never trust a saved path from another machine.
  return {
    metadata: { ...parsed.metadata, path: filePath },
    items: parsed.items,
    slidesData: parsed.slidesData ?? {}
  }
}

function sanitizeProjectFilename(name: string): string {
  const sanitized = name
    .replace(/[/\\:*?"<>|]/g, '_')
    .replace(/\.+$/g, '')
    .trim()
  return sanitized.length > 0 ? sanitized : 'Untitled Plan'
}

/**
 * Resolves the default directory for newly created worship plans:
 * uses the configured `defaultLocation` if non-empty, otherwise `<Documents>/VersAI`
 * (falling back to `<userData>/VersAI` if the OS Documents path is unavailable).
 */
export function resolveDefaultProjectDirectory(
  defaultLocation: string | undefined,
  getDocumentsPath: () => string,
  getFallbackPath?: () => string
): string {
  const configured = defaultLocation?.trim()
  if (configured) return configured
  try {
    const docs = getDocumentsPath().trim()
    if (docs) return path.join(docs, 'VersAI')
  } catch {
    // Fall back to userData below
  }
  try {
    const fallback = getFallbackPath?.().trim()
    if (fallback) return path.join(fallback, 'VersAI')
  } catch {
    // Ignore if unavailable
  }
  return ''
}

export function registerProjectHandlers(): void {
  registerServiceExport()
  ipcMain.handle('project:checkFiles', wrapHandler(checkFiles))
  ipcMain.handle('project:checkpoint', wrapHandler(saveRevision))
  ipcMain.handle('project:history', wrapHandler(listRevisions))
  ipcMain.handle('project:previewCheckpoint', wrapHandler(previewRevision))
  ipcMain.handle(
    'project:duplicate',
    wrapHandler(async (plan: ProjectData, name: string, date: string) => {
      if (!isValidProjectData(plan) || !plan.slidesData || !plan.metadata.path)
        throw new Error('Save this plan before duplicating it.')
      const serviceDate = z.string().date().parse(date)
      const title = z.string().trim().min(1).max(120).parse(name)
      const filePath = path.join(
        path.dirname(plan.metadata.path),
        sanitizeProjectFilename(title) + ' ' + serviceDate + '.json'
      )
      const slidesData: ProjectData['slidesData'] = {}
      const items = plan.items.map((item) => {
        const id = randomUUID()
        slidesData[id] = plan.slidesData[item.id] ?? []
        const legacy =
          item.type === 'song' && !item.librarySongId
            ? parseLibrarySongIdFromAgendaItemId(item.id)
            : undefined
        return { ...item, id, ...(legacy ? { librarySongId: legacy } : {}) }
      })
      const copy: ProjectData = {
        metadata: {
          id: 'project-' + randomUUID(),
          name: title + ' ' + serviceDate,
          path: filePath,
          serviceDate,
          lastModified: Date.now()
        },
        items,
        slidesData
      }
      await createPlanFile(filePath, copy)
      return copy
    })
  )

  ipcMain.handle(
    'project:getDefaultDirectory',
    wrapHandler(async () => {
      return resolveDefaultProjectDirectory(
        getAppSettings().defaultLocation,
        () => app.getPath('documents'),
        () => app.getPath('userData')
      )
    })
  )
  ipcMain.handle(
    'project:open',
    wrapHandler(
      async (targetPath: string) => {
        const stats = await fs.stat(targetPath)
        if (stats.isFile()) return readPlan(targetPath)
        if (!stats.isDirectory()) throw new Error('Choose a plan file or folder.')
        // Only keep names and timestamps. Stop parsing once the newest valid plan is found.
        const candidates: { filePath: string; mtimeMs: number }[] = []
        for (const entry of await fs.readdir(targetPath, { withFileTypes: true })) {
          if (!entry.isFile() || !/\.json$/i.test(entry.name)) continue
          const filePath = path.join(targetPath, entry.name)
          const stat = await fs.stat(filePath)
          candidates.push({ filePath, mtimeMs: stat.mtimeMs })
        }
        candidates.sort((a, b) => b.mtimeMs - a.mtimeMs)
        for (const candidate of candidates) {
          try {
            return await readPlan(candidate.filePath)
          } catch {
            /* Other JSON documents may share the same directory. */
          }
        }
        if (candidates.length)
          throw new Error(
            'No readable VersAI plan in this folder. Choose a plan file or create a new plan.'
          )
        const name = sanitizeProjectFilename(path.basename(targetPath))
        const filePath = path.join(targetPath, name + '.json')
        const data: ProjectData = {
          metadata: { id: 'project-' + Date.now(), name, path: filePath, lastModified: Date.now() },
          items: [],
          slidesData: {}
        }
        await createPlanFile(filePath, data)
        return data
      },
      z.tuple([pathSchema])
    )
  )

  ipcMain.handle(
    'project:create',
    wrapHandler(
      async (
        name: string,
        dirPath: string,
        initialItems?: ProjectItem[],
        initialSlidesData?: Record<string, ProjectSlide[]>
      ) => {
        await fs.mkdir(dirPath, { recursive: true })
        const safeName = sanitizeProjectFilename(name)
        const filePath = path.join(dirPath, `${safeName}.json`)
        const metadata: ProjectMetadata = {
          id: `project-${Date.now()}`,
          name,
          path: filePath,
          lastModified: Date.now()
        }
        const data: ProjectData = {
          metadata,
          items: initialItems || [],
          slidesData: initialSlidesData || {}
        }
        await createPlanFile(filePath, data)
        return data
      },
      z.tuple([z.string().min(1), pathSchema, z.any().optional(), z.any().optional()])
    )
  )

  ipcMain.handle(
    'project:save',
    wrapHandler(
      async (
        metadata: ProjectMetadata | null,
        items: ProjectItem[],
        slidesData: Record<string, ProjectSlide[]>
      ) => {
        let activeMeta = metadata
        let savePath = ''

        if (!activeMeta || !activeMeta.path || !activeMeta.name) {
          const appSettings = getAppSettings()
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
          const chosenName = path.basename(savePath, '.json')

          activeMeta = {
            id: `project-${Date.now()}`,
            name: chosenName,
            path: savePath,
            lastModified: Date.now()
          }
        } else {
          savePath = activeMeta.path.toLowerCase().endsWith('.json')
            ? activeMeta.path
            : path.join(activeMeta.path, `${sanitizeProjectFilename(activeMeta.name)}.json`)
          activeMeta = {
            ...activeMeta,
            path: savePath
          }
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

        await fs.mkdir(path.dirname(savePath), { recursive: true })
        if (!isValidProjectData(data)) throw new Error('Could not save invalid plan contents.')
        await writeTextFile(savePath, JSON.stringify(data, null, 2))
        return updatedMetadata
      }
    )
  )

  ipcMain.handle(
    'project:autosave',
    wrapHandler(async (snapshot: AutosaveSnapshot) => {
      if (!snapshot || snapshot.version !== 1) {
        return { success: false, error: { message: 'Invalid autosave snapshot' } }
      }
      try {
        return await writeAutosaveSnapshot({
          ...snapshot,
          savedAt: snapshot.savedAt || Date.now()
        })
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        void log.error('files', 'Autosave write failed', { message })
        throw error
      }
    })
  )

  ipcMain.handle(
    'project:autosave:probe',
    wrapHandler(async (): Promise<AutosaveProbeResult> => probeAutosaveRecovery())
  )

  ipcMain.handle(
    'project:autosave:discard',
    wrapHandler(async () => {
      await discardAutosaveRecovery()
    })
  )
}
