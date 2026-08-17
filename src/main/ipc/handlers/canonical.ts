import { ipcMain } from 'electron'
import {
  getBackfillStatus,
  type TranslationBackfillStatus
} from '../../../db/migrateCanonicalVerses'
import { wrapHandler } from '../wrapHandler'

export function registerCanonicalHandlers(): void {
  ipcMain.handle(
    'canonical:getBackfillStatus',
    wrapHandler(async (): Promise<TranslationBackfillStatus[]> => getBackfillStatus())
  )
}
