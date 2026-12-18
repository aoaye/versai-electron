import { ipcMain, dialog, type WebContents } from 'electron'
import fs from 'fs/promises'
import { writeTextFile } from '../../writeTextFile'
import { z } from 'zod'
import { wrapHandler } from '../wrapHandler'
import { pathSchema } from '../schemas'

export function registerFsHandlers(): void {
  // A native Save dialog grants one write to this renderer at the chosen path.
  const exportsBySender = new WeakMap<WebContents, Set<string>>()
  ipcMain.handle(
    'fs:selectDirectory',
    wrapHandler(async () => {
      const result = await dialog.showOpenDialog({
        properties: ['openDirectory']
      })
      if (result.canceled || result.filePaths.length === 0) {
        return { success: false, error: { message: 'Selection canceled' } }
      }
      return result.filePaths[0]
    })
  )

  ipcMain.handle(
    'fs:selectFile',
    wrapHandler(async (filters?: { name: string; extensions: string[] }[]) => {
      const result = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: filters || [{ name: 'All Files', extensions: ['*'] }]
      })
      if (result.canceled || result.filePaths.length === 0) {
        return { success: false, error: { message: 'Selection canceled' } }
      }
      return result.filePaths[0]
    })
  )

  ipcMain.handle(
    'fs:selectFiles',
    wrapHandler(async (filters?: { name: string; extensions: string[] }[]) => {
      const result = await dialog.showOpenDialog({
        properties: ['openFile', 'multiSelections'],
        filters: filters || [{ name: 'All Files', extensions: ['*'] }]
      })
      if (result.canceled || result.filePaths.length === 0) {
        return { success: false, error: { message: 'Selection canceled' } }
      }
      return result.filePaths
    })
  )

  const chooseExport = wrapHandler(
    async (options?: {
      title?: string
      defaultPath?: string
      filters?: { name: string; extensions: string[] }[]
    }) => {
      const result = await dialog.showSaveDialog({
        title: options?.title,
        defaultPath: options?.defaultPath,
        filters: options?.filters || [{ name: 'All Files', extensions: ['*'] }]
      })
      if (result.canceled || !result.filePath)
        return { success: false, error: { message: 'Selection canceled' } }
      return result.filePath
    }
  )
  ipcMain.handle('fs:selectSavePath', async (event, options) => {
    const result = await chooseExport(event, options)
    if (result.success && typeof result.data === 'string') {
      const paths = exportsBySender.get(event.sender) ?? new Set<string>()
      if (paths.size >= 16) paths.delete(paths.values().next().value!)
      paths.add(result.data)
      exportsBySender.set(event.sender, paths)
    }
    return result
  })

  ipcMain.handle(
    'fs:readFile',
    wrapHandler(async (filePath: string) => fs.readFile(filePath, 'utf-8'), z.tuple([pathSchema]))
  )

  const writeExport = wrapHandler(writeTextFile, z.tuple([pathSchema, z.string()]))
  ipcMain.handle('fs:writeFile', (event, filePath, content) => {
    if (!exportsBySender.get(event.sender)?.delete(filePath)) {
      return { success: false, error: { message: 'Choose the export destination again.' } }
    }
    return writeExport(event, filePath, content)
  })

  ipcMain.handle(
    'fs:readFileBuffer',
    wrapHandler(
      async (filePath: string) => {
        const buffer = await fs.readFile(filePath)
        return new Uint8Array(buffer)
      },
      z.tuple([pathSchema])
    )
  )
}
