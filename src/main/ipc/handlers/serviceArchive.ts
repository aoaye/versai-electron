import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { wrapHandler } from '../wrapHandler'
import { getMainWindow } from '../../windowManager'
import { ARCHIVE_SOURCE_KEYS } from '../../../shared/serviceArchive/ingestTypes'
import {
  ARCHIVE_SEARCH_MAX_LIMIT,
  ARCHIVE_SEARCH_MAX_QUERY_LEN
} from '../../../shared/serviceArchive/archiveSearch'
import {
  cancelArchiveIngest,
  cancelArchiveSearchRequest,
  enqueueArchiveIngest,
  getArchiveIngestStatus,
  listArchiveIngestJobsStatus,
  performArchiveSearch,
  reconcileArchiveIngest,
  type ArchiveSearchIpcInput
} from '../../serviceArchive/ipcFacade'
import { ArchiveSearchAbortError } from '../../serviceArchive/archiveSearchService'
import {
  getArchivedServiceSummary,
  listArchivedServiceSummaries
} from '../../../db/repositories/serviceArchiveRepository'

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

const archiveSearchInputSchema = z.tuple([
  z
    .object({
      text: z.string().max(ARCHIVE_SEARCH_MAX_QUERY_LEN).optional(),
      filters: z
        .object({
          serviceRunIds: z.array(z.string().min(1).max(128)).max(64).optional(),
          sourceKeys: z
            .array(z.enum(ARCHIVE_SOURCE_KEYS))
            .max(ARCHIVE_SOURCE_KEYS.length)
            .optional(),
          dateFrom: z.string().min(1).max(64).nullable().optional(),
          dateTo: z.string().min(1).max(64).nullable().optional(),
          scriptureCanonicalIds: z.array(z.string().min(1).max(64)).max(128).optional(),
          songResourceIds: z.array(z.string().min(1).max(128)).max(64).optional(),
          topicIds: z.array(z.string().min(1).max(128)).max(64).optional(),
          participantIds: z.array(z.string().min(1).max(128)).max(64).optional()
        })
        .strict()
        .optional(),
      limit: z.number().int().positive().max(ARCHIVE_SEARCH_MAX_LIMIT).optional(),
      cursor: z.string().min(1).max(2048).nullable().optional(),
      surface: z.enum(['archive_workspace', 'main', 'renderer', 'live']).optional(),
      includeDebug: z.boolean().optional(),
      requestId: z.string().min(1).max(128).optional()
    })
    .strict()
])

const archiveSearchCancelSchema = z.tuple([z.string().min(1).max(128)])

const listServicesSchema = z.tuple([
  z
    .object({
      includeDeleted: z.boolean().optional()
    })
    .strict()
])

const getServiceSchema = z.tuple([z.string().min(1).max(128)])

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

  ipcMain.handle('serviceArchive:search', async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async (input: ArchiveSearchIpcInput) => {
      try {
        return await performArchiveSearch(input)
      } catch (err) {
        if (err instanceof ArchiveSearchAbortError) {
          // Surface cancellation as a structured failure rather than a thrown error
          // so renderer UIs can distinguish it from real errors.
          return {
            success: false,
            error: { message: err.message, code: err.code }
          }
        }
        throw err
      }
    }, archiveSearchInputSchema)(event, ...raw)
  })

  ipcMain.handle(
    'serviceArchive:cancelSearch',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (requestId: string) => {
        return { cancelled: cancelArchiveSearchRequest(requestId) }
      }, archiveSearchCancelSchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceArchive:listServices',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (options: { includeDeleted?: boolean }) => listArchivedServiceSummaries(options),
        listServicesSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceArchive:getService',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (serviceRunId: string) => {
        return getArchivedServiceSummary(serviceRunId)
      }, getServiceSchema)(event, ...raw)
    }
  )
}

export const SERVICE_ARCHIVE_IPC_CHANNELS = [
  'serviceArchive:enqueue',
  'serviceArchive:getStatus',
  'serviceArchive:listStatus',
  'serviceArchive:cancel',
  'serviceArchive:reconcile',
  'serviceArchive:search',
  'serviceArchive:cancelSearch',
  'serviceArchive:listServices',
  'serviceArchive:getService'
] as const
