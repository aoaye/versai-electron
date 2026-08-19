import { ipcMain } from 'electron'
import { z } from 'zod'
import { getChunkGenerationStatus } from '../../../db/migrateChunks'
import { CHUNK_TYPES, type ChunkType } from '../../../shared/retrieval/types'
import { scheduleChunkGeneration } from '../../chunkGenerationDriver'
import { wrapHandler } from '../wrapHandler'

const chunkTypeSchema = z.enum(CHUNK_TYPES)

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
}
