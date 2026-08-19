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
  setDesiredEmbeddingTier
} from '../../modelManagerDriver'
import { wrapHandler } from '../wrapHandler'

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

  ipcMain.handle(
    'retrieval:setDesiredTier',
    wrapHandler(
      async (tier: 'fast' | 'balanced' | 'accurate') => setDesiredEmbeddingTier(tier),
      z.tuple([tierSchema])
    )
  )
}
