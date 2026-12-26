import { getSqlite } from '../../../db/db'
import { findContextMatches } from '../../knowledgeGraph/archiveSearch'
import { projectNext } from '../../knowledgeGraph/graphRepository'
import { canExportReview } from '../../../shared/serviceArchive/types'
import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { operatorFrame } from '../operatorFrame'
import { printGuide, printGuideSchema } from '../../serviceArchive/printGuide'
import { wrapHandler } from '../wrapHandler'
import { getMainWindow } from '../../windowManager'
import { ARCHIVE_SOURCE_KEYS } from '../../../shared/serviceArchive/ingestTypes'
import {
  ARCHIVE_SEARCH_MAX_LIMIT,
  ARCHIVE_SEARCH_MAX_QUERY_LEN
} from '../../../shared/serviceArchive/archiveSearch'
import {
  archiveMaintenanceRequestSchema,
  saveArchiveQueryInputSchema,
  updateArchiveQueryInputSchema,
  createCollectionInputSchema,
  updateCollectionInputSchema,
  addCollectionItemInputSchema,
  updateCollectionItemInputSchema,
  reorderCollectionInputSchema
} from '../../../shared/serviceArchive'
import {
  buildArchiveIntegrityReport,
  cancelArchiveMaintenance,
  getArchiveMaintenanceStatus,
  listArchiveMaintenanceStatuses,
  runArchiveMaintenance
} from '../../serviceArchive/archiveMaintenanceHost'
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
  renameArchivedService,
  updateArchivedServiceMetadata,
  getArchivedServiceSummary,
  listArchivedServiceSummaries
} from '../../../db/repositories/serviceArchiveRepository'
import {
  addArchiveCollectionItem,
  createArchiveCollection,
  createSavedArchiveQuery,
  deleteArchiveCollection,
  deleteSavedArchiveQuery,
  getArchiveCollection,
  getSavedArchiveQuery,
  listArchiveCollectionItems,
  listArchiveCollections,
  listSavedArchiveQueries,
  removeArchiveCollectionItem,
  reopenSavedArchiveQuery,
  reorderArchiveCollection,
  updateArchiveCollection,
  updateArchiveCollectionItem,
  updateSavedArchiveQuery
} from '../../../db/repositories/archiveCollectionsRepository'
import { exportArchiveCollection } from '../../serviceArchive/collectionExport'
import {
  dismissLearnedPattern,
  evaluateQuietLivePatternHint,
  listLearnedPatterns,
  overrideLearnedPattern
} from '../../knowledgeGraph/learnedPatternsRepository'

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

const savedQueryCreateSchema = z.tuple([saveArchiveQueryInputSchema])
const savedQueryUpdateSchema = z.tuple([updateArchiveQueryInputSchema])
const collectionCreateSchema = z.tuple([createCollectionInputSchema])
const collectionUpdateSchema = z.tuple([updateCollectionInputSchema])
const collectionItemAddSchema = z.tuple([addCollectionItemInputSchema])
const collectionItemUpdateSchema = z.tuple([updateCollectionItemInputSchema])
const collectionReorderSchema = z.tuple([reorderCollectionInputSchema])
const collectionExportSchema = z.tuple([
  z
    .object({
      collectionId: z.string().min(1).max(128),
      format: z.enum(['markdown', 'json']),
      scope: z.enum(['reference_only', 'self_contained']),
      savedQueryId: z.string().min(1).max(128).nullable().optional()
    })
    .strict()
])

const auditSchema = emptySchema
const maintainSchema = z.tuple([archiveMaintenanceRequestSchema])
const maintenanceIdSchema = z.tuple([z.string().min(1).max(128)])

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

  ipcMain.handle(
    'serviceArchive:contextMatches',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!operatorFrame(event)) return unauthorized()
      return wrapHandler(
        (
          query: string,
          filters?: import('../../../shared/serviceArchive/contextMatches').ArchiveContextFilters
        ) => {
          const db = getSqlite()
          projectNext(db)
          return findContextMatches(db, query, filters)
        },
        z
          .tuple([
            z.string().trim().min(1).max(ARCHIVE_SEARCH_MAX_QUERY_LEN),
            z
              .object({
                series: z.string().max(80).optional(),
                serviceType: z.string().max(80).optional(),
                dateFrom: z
                  .string()
                  .regex(/^\d{4}-\d{2}-\d{2}$/)
                  .optional()
              })
              .strict()
              .optional()
          ])
          .or(z.tuple([z.string().trim().min(1).max(ARCHIVE_SEARCH_MAX_QUERY_LEN)]))
      )(event, ...raw)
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

  ipcMain.handle('serviceArchive:rename', async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(
      async (id: string, title: string) => renameArchivedService(id, title),
      z.tuple([z.string().min(1).max(128), z.string().trim().min(1).max(200)])
    )(event, ...raw)
  })
  ipcMain.handle(
    'serviceArchive:updateMetadata',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!operatorFrame(event)) return unauthorized()
      return wrapHandler(
        ({ serviceRunId, ...patch }) => ({
          updated: updateArchivedServiceMetadata(serviceRunId, patch)
        }),
        z.tuple([
          z
            .object({
              serviceRunId: z.string().min(1).max(128),
              title: z.string().trim().min(1).max(200).optional(),
              series: z.string().max(80).nullable().optional(),
              serviceType: z.string().max(80).nullable().optional(),
              tags: z.array(z.string().max(40)).max(24).optional(),
              trim: z
                .object({
                  startMs: z.number().int().nonnegative().nullable(),
                  endMs: z.number().int().positive().nullable()
                })
                .strict()
                .optional()
            })
            .strict()
        ])
      )(event, ...raw)
    }
  )
  ipcMain.handle(
    'serviceArchive:printGuide',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!operatorFrame(event)) return unauthorized()
      return wrapHandler(async ({ serviceRunId, text }) => {
        const detail = getArchivedServiceSummary(serviceRunId)
        if (!detail || !detail.archive.visibility.mayExport || !canExportReview(detail.summary)) {
          throw new Error('This archive is unavailable for export.')
        }
        return { pdf: await printGuide(text) }
      }, printGuideSchema)(event, ...raw)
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

  /* -------------------- Saved queries (VRS-272) -------------------- */
  ipcMain.handle(
    'serviceArchive:listSavedQueries',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async () => listSavedArchiveQueries(), emptySchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceArchive:getSavedQuery',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (id: string) => getSavedArchiveQuery(id), jobIdSchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceArchive:createSavedQuery',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (input) => createSavedArchiveQuery(input), savedQueryCreateSchema)(
        event,
        ...raw
      )
    }
  )

  ipcMain.handle(
    'serviceArchive:updateSavedQuery',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (input) => updateSavedArchiveQuery(input), savedQueryUpdateSchema)(
        event,
        ...raw
      )
    }
  )

  ipcMain.handle(
    'serviceArchive:deleteSavedQuery',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (id: string) => ({ deleted: deleteSavedArchiveQuery(id) }),
        jobIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceArchive:reopenSavedQuery',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (id: string) => reopenSavedArchiveQuery(id), jobIdSchema)(
        event,
        ...raw
      )
    }
  )

  /* -------------------- Collections (VRS-272) -------------------- */
  ipcMain.handle(
    'serviceArchive:listCollections',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async () => listArchiveCollections(), emptySchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceArchive:getCollection',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (id: string) => {
        const collection = getArchiveCollection(id)
        if (!collection) return { collection: null, items: [] }
        return { collection, items: listArchiveCollectionItems(id) }
      }, jobIdSchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceArchive:createCollection',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (input) => createArchiveCollection(input), collectionCreateSchema)(
        event,
        ...raw
      )
    }
  )

  ipcMain.handle(
    'serviceArchive:updateCollection',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (input) => updateArchiveCollection(input), collectionUpdateSchema)(
        event,
        ...raw
      )
    }
  )

  ipcMain.handle(
    'serviceArchive:deleteCollection',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (id: string) => ({ deleted: deleteArchiveCollection(id) }),
        jobIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceArchive:addCollectionItem',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (input) => addArchiveCollectionItem(input), collectionItemAddSchema)(
        event,
        ...raw
      )
    }
  )

  ipcMain.handle(
    'serviceArchive:updateCollectionItem',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (input) => updateArchiveCollectionItem(input),
        collectionItemUpdateSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceArchive:removeCollectionItem',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (id: string) => ({ removed: removeArchiveCollectionItem(id) }),
        jobIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceArchive:reorderCollection',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (input) => reorderArchiveCollection(input), collectionReorderSchema)(
        event,
        ...raw
      )
    }
  )

  ipcMain.handle(
    'serviceArchive:exportCollection',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (input) => {
        const result = exportArchiveCollection(input)
        return {
          filename: result.filename,
          mimeType: result.mimeType,
          contents: result.contents,
          missingRefCount: result.missingRefCount,
          privateTextRedacted: result.privateTextRedacted,
          manifest: result.manifest
        }
      }, collectionExportSchema)(event, ...raw)
    }
  )

  /* -------------------- Maintenance (VRS-273) -------------------- */
  ipcMain.handle('serviceArchive:audit', async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => buildArchiveIntegrityReport(), auditSchema)(event, ...raw)
  })

  ipcMain.handle(
    'serviceArchive:maintain',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (input) => runArchiveMaintenance(input), maintainSchema)(
        event,
        ...raw
      )
    }
  )

  ipcMain.handle(
    'serviceArchive:getMaintenanceStatus',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (requestId?: string) => {
          if (typeof requestId === 'string' && requestId.length > 0) {
            return getArchiveMaintenanceStatus(requestId)
          }
          return listArchiveMaintenanceStatuses()
        },
        z.tuple([z.string().min(1).max(128).optional()])
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceArchive:cancelMaintenance',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (requestId: string) => {
        const record = cancelArchiveMaintenance(requestId)
        return { cancelled: record?.status === 'cancelled', record }
      }, maintenanceIdSchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceArchive:listLearnedPatterns',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!operatorFrame(event)) return unauthorized()
      return wrapHandler(
        async (options?: { includeHistorical?: boolean; includeDismissed?: boolean }) =>
          listLearnedPatterns(options),
        z.union([
          z.tuple([]),
          z.tuple([
            z
              .object({
                includeHistorical: z.boolean().optional(),
                includeDismissed: z.boolean().optional()
              })
              .strict()
              .optional()
          ])
        ])
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceArchive:overrideLearnedPattern',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!operatorFrame(event)) return unauthorized()
      return wrapHandler(
        async (patternId: string, overrideValue: string | null) => ({
          updated: overrideLearnedPattern(patternId, overrideValue)
        }),
        z.tuple([z.string().min(1).max(128), z.string().max(120).nullable()])
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceArchive:dismissLearnedPattern',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!operatorFrame(event)) return unauthorized()
      return wrapHandler(
        async (patternId: string) => ({ dismissed: dismissLearnedPattern(patternId) }),
        z.tuple([z.string().min(1).max(128)])
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceArchive:evaluateLivePatternHint',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!operatorFrame(event)) return unauthorized()
      return wrapHandler(
        async (input: {
          activeSpeakerPersonId: string | null
          speakerVerified: boolean
          installedTranslationIds: string[]
        }) => evaluateQuietLivePatternHint(input),
        z.tuple([
          z
            .object({
              activeSpeakerPersonId: z.string().max(128).nullable(),
              speakerVerified: z.boolean(),
              installedTranslationIds: z.array(z.string().max(32)).max(64)
            })
            .strict()
        ])
      )(event, ...raw)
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
  'serviceArchive:contextMatches',
  'serviceArchive:cancelSearch',
  'serviceArchive:rename',
  'serviceArchive:listServices',
  'serviceArchive:updateMetadata',
  'serviceArchive:printGuide',
  'serviceArchive:getService',
  'serviceArchive:listSavedQueries',
  'serviceArchive:getSavedQuery',
  'serviceArchive:createSavedQuery',
  'serviceArchive:updateSavedQuery',
  'serviceArchive:deleteSavedQuery',
  'serviceArchive:reopenSavedQuery',
  'serviceArchive:listCollections',
  'serviceArchive:getCollection',
  'serviceArchive:createCollection',
  'serviceArchive:updateCollection',
  'serviceArchive:deleteCollection',
  'serviceArchive:addCollectionItem',
  'serviceArchive:updateCollectionItem',
  'serviceArchive:removeCollectionItem',
  'serviceArchive:reorderCollection',
  'serviceArchive:exportCollection',
  'serviceArchive:audit',
  'serviceArchive:maintain',
  'serviceArchive:getMaintenanceStatus',
  'serviceArchive:cancelMaintenance',
  'serviceArchive:listLearnedPatterns',
  'serviceArchive:overrideLearnedPattern',
  'serviceArchive:dismissLearnedPattern',
  'serviceArchive:evaluateLivePatternHint'
] as const
