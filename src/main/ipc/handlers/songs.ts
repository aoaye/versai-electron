import { ipcMain } from 'electron'
import { z } from 'zod'
import {
  getAllSongs,
  getSongById,
  toggleSongFavorite,
  logSongUsage,
  getRecentSongs,
  getMostUsedSongs,
  createSong,
  updateSong,
  deleteSong
} from '../../../db/repositories/songRepository'
import { getRetrievalEngine } from '../../retrieval/retrievalEngine'
import { getSuggestedStarterSongIds } from '../../../db/repositories/usageRepository'
import { wrapHandler } from '../wrapHandler'
import { idSchema } from '../schemas'
import { ensureDate } from '../utils'

export function registerSongHandlers(): void {
  ipcMain.handle(
    'songs:getAll',
    wrapHandler(async () => getAllSongs())
  )

  ipcMain.handle(
    'songs:search',
    wrapHandler(async (query: string, limit?: number) =>
      getRetrievalEngine().searchSongs(query, limit)
    )
  )

  ipcMain.handle(
    'songs:rebuildFts',
    wrapHandler(async () => {
      const { rebuildSongsFts } = await import('../../../db/songFts')
      return rebuildSongsFts()
    })
  )

  ipcMain.handle(
    'songs:getById',
    wrapHandler(
      async (id: string, options?: { versionId?: string | null }) => getSongById(id, options ?? {}),
      z.tuple([idSchema, z.object({ versionId: z.string().nullable().optional() }).optional()])
    )
  )

  ipcMain.handle(
    'songs:listVersions',
    wrapHandler(
      async (songId: string) => {
        const { listSongVersions } = await import('../../../db/repositories/songRepository')
        return listSongVersions(songId)
      },
      z.tuple([idSchema])
    )
  )

  ipcMain.handle(
    'songs:getStructure',
    wrapHandler(
      async (songId: string, options?: { versionId?: string | null }) => {
        const { getSongStructure } = await import('../../../db/repositories/songRepository')
        return getSongStructure(songId, options ?? {})
      },
      z.tuple([idSchema, z.object({ versionId: z.string().nullable().optional() }).optional()])
    )
  )

  ipcMain.handle(
    'songs:saveContentVersion',
    wrapHandler(async (input: unknown) => {
      const { saveContentVersion } = await import('../../../db/repositories/songRepository')
      const parsed = z
        .object({
          songId: z.string().min(1),
          title: z.string().min(1),
          artist: z.string().nullable().optional(),
          composer: z.string().nullable().optional(),
          isFavorite: z.boolean().optional(),
          tags: z.array(z.string()).optional(),
          structure: z.any(),
          projectedLyrics: z.string().nullable(),
          projectedVerseArrangement: z.string().nullable(),
          createIfMissing: z.boolean().optional()
        })
        .parse(input)
      return saveContentVersion(parsed)
    })
  )

  ipcMain.handle(
    'songs:toggleFavorite',
    wrapHandler(async (id: string) => toggleSongFavorite(id), z.tuple([idSchema]))
  )

  ipcMain.handle(
    'songs:logRecentUsage',
    wrapHandler(async (id: string) => logSongUsage(id), z.tuple([idSchema]))
  )

  ipcMain.handle(
    'songs:getRecent',
    wrapHandler(async (limit?: number) => getRecentSongs(limit))
  )

  ipcMain.handle(
    'songs:getMostUsed',
    wrapHandler(async (limit?: number) => getMostUsedSongs(limit))
  )

  ipcMain.handle(
    'songs:getSuggestedStarters',
    wrapHandler(async (limit?: number) => getSuggestedStarterSongIds(limit ?? 5))
  )

  ipcMain.handle(
    'songs:create',
    wrapHandler(
      async (
        songData: Omit<Parameters<typeof createSong>[0], 'createdAt' | 'updatedAt'> & {
          createdAt: unknown
          updatedAt: unknown
        },
        tagNames: string[]
      ) => {
        const parsedSongData = {
          ...songData,
          createdAt: ensureDate(songData.createdAt),
          updatedAt: ensureDate(songData.updatedAt)
        }
        await createSong(parsedSongData as Parameters<typeof createSong>[0], tagNames)
      }
    )
  )

  ipcMain.handle(
    'songs:update',
    wrapHandler(
      async (
        id: string,
        songData: Omit<Parameters<typeof updateSong>[1], 'updatedAt'> & { updatedAt?: unknown },
        tagNames?: string[]
      ) => {
        const parsedSongData = { ...songData }
        if (songData.updatedAt !== undefined) {
          parsedSongData.updatedAt = ensureDate(songData.updatedAt)
        }
        await updateSong(id, parsedSongData as Parameters<typeof updateSong>[1], tagNames)
      },
      z.tuple([idSchema, z.any(), z.any().optional()])
    )
  )

  ipcMain.handle(
    'songs:delete',
    wrapHandler(async (id: string) => deleteSong(id), z.tuple([idSchema]))
  )

  ipcMain.handle(
    'songs:scanAnomalies',
    wrapHandler(
      async (input: { songId: string; structure: unknown }) => {
        const { scanSongAnomalies } = await import('../../../db/repositories/songAnomalyScan')
        return scanSongAnomalies(
          input.songId,
          input.structure as import('../../../shared/songModel/types').PersistedSongStructure
        )
      },
      z.tuple([
        z.object({
          songId: idSchema,
          structure: z.unknown()
        })
      ])
    )
  )

  ipcMain.handle(
    'songs:recordAnomalyReview',
    wrapHandler(
      async (input: {
        songId: string
        songVersionId: string
        findingKey: string
        sourceHash: string
        decision: 'dismissed' | 'intentional'
      }) => {
        const { recordAnomalyReviewDecision } =
          await import('../../../db/repositories/songAnomalyReviewRepository')
        return recordAnomalyReviewDecision(input)
      },
      z.tuple([
        z.object({
          songId: idSchema,
          songVersionId: idSchema,
          findingKey: z.string().min(1),
          sourceHash: z.string().min(1),
          decision: z.enum(['dismissed', 'intentional'])
        })
      ])
    )
  )

  ipcMain.handle(
    'songs:scanTaxonomySuggestions',
    wrapHandler(
      async (input: { songId: string; structure: unknown; existingTags: string[] }) => {
        const { scanSongTaxonomySuggestions } =
          await import('../../../db/repositories/songTaxonomyScan')
        return scanSongTaxonomySuggestions({
          songId: input.songId,
          structure:
            input.structure as import('../../../shared/songModel/types').PersistedSongStructure,
          existingTags: input.existingTags
        })
      },
      z.tuple([
        z.object({
          songId: idSchema,
          structure: z.unknown(),
          existingTags: z.array(z.string())
        })
      ])
    )
  )

  ipcMain.handle(
    'songs:recordTaxonomyReview',
    wrapHandler(
      async (input: {
        songId: string
        songVersionId: string
        findingKey: string
        sourceHash: string
        decision: 'dismissed' | 'accepted'
      }) => {
        const { recordTaxonomyReviewDecision } =
          await import('../../../db/repositories/songTaxonomyReviewRepository')
        return recordTaxonomyReviewDecision(input)
      },
      z.tuple([
        z.object({
          songId: idSchema,
          songVersionId: idSchema,
          findingKey: z.string().min(1),
          sourceHash: z.string().min(1),
          decision: z.enum(['dismissed', 'accepted'])
        })
      ])
    )
  )
}
