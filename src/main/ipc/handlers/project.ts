import { ipcMain, dialog, app } from 'electron'
import fs from 'fs/promises'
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
            const folderName = sanitizeProjectFilename(path.basename(targetPath))
            filePath = path.join(targetPath, `${folderName}.json`)
            const metadata: ProjectMetadata = {
              id: `project-${Date.now()}`,
              name: folderName,
              path: filePath,
              lastModified: Date.now()
            }
            const data: ProjectData = {
              metadata,
              items: [],
              slidesData: {}
            }
            await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8')
            return data
          }

          validPlans.sort((a, b) => b.mtimeMs - a.mtimeMs)
          const selectedPlan = validPlans[0]
          selectedPlan.data.metadata.path = selectedPlan.filePath
          return selectedPlan.data
        }

        const content = await fs.readFile(filePath, 'utf-8')
        const data = JSON.parse(content) as ProjectData

        if (!isValidProjectData(data)) {
          return { success: false, error: { message: 'Invalid VersAI plan file format' } }
        }

        data.metadata.path = filePath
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
        await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8')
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
        await fs.writeFile(savePath, JSON.stringify(data, null, 2), 'utf-8')
        console.log(`Saved plan to ${savePath}`)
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
