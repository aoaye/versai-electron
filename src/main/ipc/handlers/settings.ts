import { ipcMain } from 'electron'
import type { AppSettings } from '../../../shared/types'
import { getAppSettings, updateAppSettings } from '../../store'
import { wrapHandler } from '../wrapHandler'

export function registerSettingsHandlers(): void {
  ipcMain.handle(
    'settings:get',
    wrapHandler(async (): Promise<AppSettings> => getAppSettings())
  )

  ipcMain.handle(
    'settings:update',
    wrapHandler(async (settings: Partial<AppSettings>) => {
      updateAppSettings(settings)
    })
  )
}
