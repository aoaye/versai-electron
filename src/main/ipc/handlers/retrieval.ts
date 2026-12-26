import { ipcMain } from 'electron'
import { z } from 'zod'
import { getChunkGenerationStatus } from '../../../db/migrateChunks'
import { CHUNK_TYPES, type ChunkType } from '../../../shared/retrieval/types'
import { scheduleChunkGeneration } from '../../chunkGenerationDriver'
import {
  activateRetrievalModel,
  getRetrievalModelStatus,
  installRetrievalModel,
  listRetrievalModels,
  removeRetrievalModel,
  setDesiredEmbeddingTier
} from '../../modelManagerDriver'
import { operatorFrame } from '../operatorFrame'
import { wrapHandler } from '../wrapHandler'
import { getRetrievalEngine } from '../../retrieval/retrievalEngine'
import type { RetrievalSurface } from '../../../shared/retrieval/retrievalProfile'

const chunkTypeSchema = z.enum(CHUNK_TYPES)
const modelIdSchema = z.string().min(1)
const tierSchema = z.enum(['fast', 'balanced', 'accurate'])

export function registerRetrievalHandlers(): void {
  ipcMain.handle(
    'retrieval:getChunkGenerationStatus',
    wrapHandler(async () => getChunkGenerationStatus())
  )

  ipcMain.handle(
    'retrieval:startChunkGeneration',
    wrapHandler(
      async (types: ChunkType[]) => {
        scheduleChunkGeneration(types.length > 0 ? types : undefined)
        return getChunkGenerationStatus()
      },
      z.tuple([z.array(chunkTypeSchema)])
    )
  )

  ipcMain.handle(
    'retrieval:listModels',
    wrapHandler(async () => listRetrievalModels())
  )

  ipcMain.handle(
    'retrieval:getModelStatus',
    wrapHandler(async () => getRetrievalModelStatus())
  )

  ipcMain.handle(
    'retrieval:installModel',
    wrapHandler(async (modelId: string) => installRetrievalModel(modelId), z.tuple([modelIdSchema]))
  )

  ipcMain.handle(
    'retrieval:activateModel',
    wrapHandler(
      async (modelId: string) => activateRetrievalModel(modelId),
      z.tuple([modelIdSchema])
    )
  )

  ipcMain.handle('retrieval:removeModel', async (event, ...args: unknown[]) => {
    if (!operatorFrame(event)) return { success: false, error: { message: 'Unauthorized' } }
    return wrapHandler(
      async (modelId: string) => removeRetrievalModel(modelId),
      z.tuple([modelIdSchema])
    )(event, ...args)
  })

  ipcMain.handle(
    'retrieval:setDesiredTier',
    wrapHandler(
      async (tier: 'fast' | 'balanced' | 'accurate') => setDesiredEmbeddingTier(tier),
      z.tuple([tierSchema])
    )
  )

  ipcMain.handle(
    'retrieval:search',
    wrapHandler(
      async (
        query: string,
        options?: {
          searchTranslationIds?: string[]
          translationIds?: string[]
          displayTranslationId?: string | null
          languageTag?: string | null
          surface?: RetrievalSurface
          limit?: number
          semanticK?: number
          nearbyVerse?: string
          includeFusionDebug?: boolean
        }
      ) =>
        getRetrievalEngine().search({
          query,
          searchTranslationIds: options?.searchTranslationIds,
          translationIds: options?.translationIds,
          displayTranslationId: options?.displayTranslationId,
          languageTag: options?.languageTag,
          surface: options?.surface,
          limit: options?.limit,
          semanticK: options?.semanticK,
          nearbyVerse: options?.nearbyVerse,
          includeFusionDebug: options?.includeFusionDebug
        }),
      z.tuple([
        z.string().min(1).max(2048),
        z
          .object({
            searchTranslationIds: z.array(z.string().min(1)).max(32).optional(),
            translationIds: z.array(z.string().min(1)).max(32).optional(),
            displayTranslationId: z.string().min(1).nullable().optional(),
            languageTag: z.string().nullable().optional(),
            surface: z.enum(['manual', 'live']).optional(),
            limit: z.number().int().positive().max(50).optional(),
            semanticK: z.number().int().positive().max(50).optional(),
            nearbyVerse: z
              .string()
              .regex(/^[A-Z0-9]{2,3}\.\d+\.\d+$/)
              .optional(),
            includeFusionDebug: z.boolean().optional()
          })
          .optional()
      ])
    )
  )
}
