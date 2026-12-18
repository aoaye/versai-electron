import { ipcMain, dialog } from 'electron'
import fs from 'fs/promises'
import { writeTextFile } from '../../writeTextFile'
import { z } from 'zod'
import { wrapHandler } from '../wrapHandler'
import { pathSchema } from '../schemas'

export function registerFsHandlers(): void {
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

  ipcMain.handle(
    'fs:selectSavePath',
    wrapHandler(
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
        if (result.canceled || !result.filePath) {
          return { success: false, error: { message: 'Selection canceled' } }
        }
        return result.filePath
      }
    )
  )

  ipcMain.handle(
    'fs:readFile',
    wrapHandler(async (filePath: string) => fs.readFile(filePath, 'utf-8'), z.tuple([pathSchema]))
  )

  ipcMain.handle(
    'fs:writeFile',
    wrapHandler(
      async (filePath: string, content: string) => {
        await writeTextFile(filePath, content)
      },
      z.tuple([pathSchema, z.string()])
    )
  )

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
