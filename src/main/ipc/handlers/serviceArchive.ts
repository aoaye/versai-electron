import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { wrapHandler } from '../wrapHandler'
import { getMainWindow } from '../../windowManager'
import { ARCHIVE_SOURCE_KEYS } from '../../../shared/serviceArchive/ingestTypes'
import {
  cancelArchiveIngest,
  enqueueArchiveIngest,
  getArchiveIngestStatus,
  listArchiveIngestJobsStatus,
  reconcileArchiveIngest
} from '../../serviceArchive/ipcFacade'

function isOperatorSender(event: { sender: { id: number } }): boolean {
  const main = getMainWindow()
  return Boolean(main && !main.isDestroyed() && event.sender.id === main.webContents.id)
}

function unauthorized(): { success: false; error: { message: string } } {
  return { success: false, error: { message: 'Unauthorized' } }
}

const enqueueSchema = z.tuple([
  z.object({
    serviceRunId: z.string().min(1),
    sourceKey: z.enum(ARCHIVE_SOURCE_KEYS),
    sourceHash: z.string().min(1).optional(),
    deletionGeneration: z.number().int().nonnegative().optional()
  })
])

const jobIdSchema = z.tuple([z.string().min(1)])
const emptySchema = z.tuple([])

export function registerServiceArchiveHandlers(): void {
  ipcMain.handle('serviceArchive:enqueue', async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async (input) => enqueueArchiveIngest(input), enqueueSchema)(event, ...raw)
  })

  ipcMain.handle(
    'serviceArchive:getStatus',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (jobId: string) => getArchiveIngestStatus(jobId), jobIdSchema)(
        event,
        ...raw
      )
    }
  )

  ipcMain.handle(
    'serviceArchive:listStatus',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async () => listArchiveIngestJobsStatus(), emptySchema)(event, ...raw)
    }
  )

  ipcMain.handle('serviceArchive:cancel', async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async (jobId: string) => {
      const job = cancelArchiveIngest(jobId)
      return { cancelled: job?.status === 'cancelled', job }
    }, jobIdSchema)(event, ...raw)
  })

  ipcMain.handle(
    'serviceArchive:reconcile',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async () => reconcileArchiveIngest(), emptySchema)(event, ...raw)
    }
  )
}

export const SERVICE_ARCHIVE_IPC_CHANNELS = [
  'serviceArchive:enqueue',
  'serviceArchive:getStatus',
  'serviceArchive:listStatus',
  'serviceArchive:cancel',
  'serviceArchive:reconcile'
] as const
