import { ipcMain, dialog } from 'electron'
import fs from 'fs/promises'
import path from 'path'
import { z } from 'zod'
import { BIBLE_INSTALL_EXTENSIONS, MAX_RAW_BIBLE_BYTES, parseBibleBuffer } from '../../bibleIO'
import {
  getInstalledBibles,
  uninstallBible,
  installBibleTranslationAsync,
  type BibleTranslationInfo
} from '../../../db/repositories/bibleRepository'
import {
  getBooksForTranslation,
  getChaptersCount,
  getVersesCount,
  getVersesByRange,
  getVersesByBook,
  searchVerses,
  hydrateCanonicalRefs,
  getFavoriteScriptures,
  addFavoriteScripture,
  deleteFavoriteScripture,
  getVersesForSelection,
  getVersesByCanonicalIds,
  resolveSelectionVerses,
  enrichSearchHitsWithSecondary,
  type ScriptureVerseInfo,
  type FavoriteScriptureInfo,
  type HydratedCanonicalRef
} from '../../../db/repositories/scriptureRepository'
import { getMainWindow } from '../../windowManager'
import { scheduleVerseTextDerivation } from '../../verseTextDerivationDriver'
import { scheduleChunkGeneration } from '../../chunkGenerationDriver'
import { parseScriptureReferenceQuery } from '../../referenceParserService'
import { alignSecondaryForPrimaryVerses } from '../../../db/repositories/scriptureAlignmentRepository'
import { wrapHandler } from '../wrapHandler'
import { idSchema } from '../schemas'
import type { ScriptureSelection, CanonicalRef } from '../../../shared/types'

export function registerBibleHandlers(): void {
  ipcMain.handle(
    'bible:install',
    wrapHandler(async (taskId: string) => {
      const result = await dialog.showOpenDialog({
        title: 'Install Bible Translation',
        filters: [{ name: 'Bible Translations', extensions: [...BIBLE_INSTALL_EXTENSIONS] }],
        properties: ['openFile']
      })

      if (result.canceled || result.filePaths.length === 0) {
        return { success: false, error: { message: 'Canceled' } }
      }

      const filePath = result.filePaths[0]
      const stats = await fs.stat(filePath)
      if (!stats.isFile()) {
        throw new Error('Selected path is not a regular file.')
      }
      if (stats.size > MAX_RAW_BIBLE_BYTES) {
        throw new Error(
          `Bible file exceeds maximum supported size (${Math.round(MAX_RAW_BIBLE_BYTES / (1024 * 1024))} MiB).`
        )
      }
      const fileBuffer = await fs.readFile(filePath)
      const fileName = path.basename(filePath)

      const parsed = parseBibleBuffer(fileBuffer, fileName)
      const fileNameWithoutExt = path.basename(filePath, path.extname(filePath))
      let translationId = parsed.translationAbbreviation
        ? parsed.translationAbbreviation
            .replace(/[^a-z0-9]/gi, '')
            .substring(0, 32)
            .toUpperCase()
        : ''
      if (!translationId || translationId.length < 2) {
        const nameParts = fileNameWithoutExt.split(/[\s_-]+/)
        translationId = nameParts[0]
          .replace(/[^a-z0-9]/gi, '')
          .substring(0, 32)
          .toUpperCase()
        if (!translationId || translationId.length < 2) {
          translationId = fileNameWithoutExt
            .replace(/[^a-z0-9]/gi, '')
            .substring(0, 8)
            .toUpperCase()
        }
      }
      if (!translationId || !parsed.verses.length)
        throw new Error('No usable translation ID or verses. Check the file format and name.')
      const name = parsed.translationName
      const previous = (await getInstalledBibles()).find((bible) => bible.id === translationId)
      const review = await dialog.showMessageBox({
        type: previous ? 'warning' : 'question',
        message: previous
          ? 'Replace ' + previous.name + ' (' + translationId + ')?'
          : 'Install ' + name + ' (' + translationId + ')?',
        detail: [
          fileName,
          name +
            ' · ' +
            parsed.language +
            ' · ' +
            parsed.verses.length.toLocaleString() +
            ' verses',
          previous
            ? 'This replaces the entire installed translation, even if the new file only contains one book.'
            : 'The translation will be available in Scriptures.'
        ].join('\n'),
        buttons: ['Cancel', previous ? 'Replace translation' : 'Install translation'],
        defaultId: previous ? 0 : 1,
        cancelId: 0
      })
      if (review.response !== 1) return { success: false, error: { message: 'Canceled' } }
      const finalTaskId =
        taskId || `install-task-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`

      installBibleTranslationAsync(
        translationId,
        name,
        parsed.language,
        parsed.languageTag,
        parsed.verses,
        (progress) => {
          const win = getMainWindow()
          if (win) {
            win.webContents.send('bible:install-progress', {
              taskId: finalTaskId,
              translationId,
              name,
              progress,
              status: progress === 100 ? 'completed' : 'installing'
            })
          }
        }
      )
        .then(() => {
          scheduleVerseTextDerivation()
          scheduleChunkGeneration()
        })
        .catch((err) => {
          const win = getMainWindow()
          if (win) {
            win.webContents.send('bible:install-progress', {
              taskId: finalTaskId,
              translationId,
              name,
              progress: 0,
              status: 'failed',
              error: err instanceof Error ? err.message : String(err)
            })
          }
        })

      return { taskId: finalTaskId, translationId, name }
    })
  )

  ipcMain.handle(
    'bible:getInstalled',
    wrapHandler(async (): Promise<BibleTranslationInfo[]> => getInstalledBibles())
  )

  ipcMain.handle(
    'bible:uninstall',
    wrapHandler(async (translationId: string) => uninstallBible(translationId), z.tuple([idSchema]))
  )

  ipcMain.handle(
    'bible:getBooks',
    wrapHandler(
      async (translationId: string) => getBooksForTranslation(translationId),
      z.tuple([idSchema])
    )
  )

  ipcMain.handle(
    'bible:getChaptersCount',
    wrapHandler(
      async (translationId: string, bookNumber: number) =>
        getChaptersCount(translationId, bookNumber),
      z.tuple([idSchema, z.number()])
    )
  )

  ipcMain.handle(
    'bible:getVersesCount',
    wrapHandler(
      async (translationId: string, bookNumber: number, chapter: number) =>
        getVersesCount(translationId, bookNumber, chapter),
      z.tuple([idSchema, z.number(), z.number()])
    )
  )

  ipcMain.handle(
    'bible:getVersesByRange',
    wrapHandler(
      async (
        translationId: string,
        bookNumber: number,
        chapter: number,
        start?: number | null,
        end?: number | null
      ): Promise<ScriptureVerseInfo[]> =>
        getVersesByRange(translationId, bookNumber, chapter, start, end),
      z.tuple([
        idSchema,
        z.number(),
        z.number(),
        z.number().nullable().optional(),
        z.number().nullable().optional()
      ])
    )
  )

  ipcMain.handle(
    'bible:getVersesByBook',
    wrapHandler(
      async (translationId: string, bookNumber: number): Promise<ScriptureVerseInfo[]> =>
        getVersesByBook(translationId, bookNumber),
      z.tuple([idSchema, z.number()])
    )
  )

  ipcMain.handle(
    'bible:search',
    wrapHandler(
      async (translationId: string, query: string, limit?: number): Promise<ScriptureVerseInfo[]> =>
        searchVerses(translationId, query, limit),
      z.tuple([idSchema, z.string(), z.number().optional()])
    )
  )

  ipcMain.handle(
    'bible:hydrateCanonicalRefs',
    wrapHandler(
      async (
        translationId: string,
        refs: Array<{
          canonicalVerseId: string
          spanEndVerseId: string
          score: number
          sources: Array<'reference' | 'lexical' | 'semantic'>
        }>
      ): Promise<HydratedCanonicalRef[]> => hydrateCanonicalRefs(translationId, refs),
      z.tuple([
        idSchema,
        z
          .array(
            z.object({
              canonicalVerseId: z.string().min(1),
              spanEndVerseId: z.string().min(1),
              score: z.number(),
              sources: z.array(z.enum(['reference', 'lexical', 'semantic']))
            })
          )
          .max(50)
      ])
    )
  )

  ipcMain.handle(
    'bible:getVersesForSelection',
    wrapHandler(
      async (translationId: string, selection: ScriptureSelection): Promise<ScriptureVerseInfo[]> =>
        getVersesForSelection(translationId, selection),
      z.tuple([
        idSchema,
        z.object({
          translationId: z.string(),
          segments: z
            .array(
              z.object({
                bookNumber: z.number(),
                bookName: z.string(),
                chapter: z.number(),
                start: z.number().optional(),
                end: z.number().optional()
              })
            )
            .max(50)
        })
      ])
    )
  )

  ipcMain.handle(
    'bible:resolveSelectionVerses',
    wrapHandler(
      async (selection: ScriptureSelection, options?: { includeSecondary?: boolean }) =>
        resolveSelectionVerses(selection, options),
      z.tuple([
        z.object({
          translationId: z.string(),
          secondaryTranslationId: z.string().nullable().optional(),
          segments: z
            .array(
              z.object({
                bookNumber: z.number(),
                bookName: z.string(),
                chapter: z.number(),
                start: z.number().optional(),
                end: z.number().optional()
              })
            )
            .max(50)
        }),
        z.object({ includeSecondary: z.boolean().optional() }).optional()
      ])
    )
  )

  ipcMain.handle(
    'bible:enrichSearchHitsWithSecondary',
    wrapHandler(
      async (
        primaryTranslationId: string,
        secondaryTranslationId: string,
        hits: ScriptureVerseInfo[]
      ) => enrichSearchHitsWithSecondary(primaryTranslationId, secondaryTranslationId, hits),
      z.tuple([
        idSchema,
        idSchema,
        z
          .array(
            z.object({
              id: z.string(),
              translationId: z.string(),
              bookNumber: z.number(),
              bookName: z.string(),
              bookAbbreviation: z.string(),
              chapter: z.number(),
              verse: z.number(),
              text: z.string()
            })
          )
          .max(100)
      ])
    )
  )

  ipcMain.handle(
    'bible:getVersesByCanonicalIds',
    wrapHandler(
      async (translationId: string, refs: CanonicalRef[]): Promise<ScriptureVerseInfo[]> =>
        getVersesByCanonicalIds(translationId, refs),
      z.tuple([
        idSchema,
        z
          .array(
            z.union([
              z.object({ canonicalVerseId: z.string().min(1) }),
              z.object({ startId: z.string().min(1), endId: z.string().min(1) })
            ])
          )
          .max(50)
      ])
    )
  )

  ipcMain.handle(
    'bible:alignSecondaryForPrimaryVerses',
    wrapHandler(
      async (
        primaryVerses: ScriptureVerseInfo[],
        secondaryTranslationId: string,
        secondaryLabel: string
      ) => alignSecondaryForPrimaryVerses(primaryVerses, secondaryTranslationId, secondaryLabel),
      z.tuple([
        z
          .array(
            z.object({
              id: z.string(),
              translationId: z.string(),
              bookNumber: z.number(),
              bookName: z.string(),
              bookAbbreviation: z.string(),
              chapter: z.number(),
              verse: z.number(),
              text: z.string()
            })
          )
          .max(500),
        idSchema,
        z.string().min(1)
      ])
    )
  )

  ipcMain.handle(
    'bible:getFavorites',
    wrapHandler(async (): Promise<FavoriteScriptureInfo[]> => getFavoriteScriptures())
  )

  ipcMain.handle(
    'bible:addFavorite',
    wrapHandler(
      async (segments: ScriptureSelection['segments']): Promise<FavoriteScriptureInfo> =>
        addFavoriteScripture(segments),
      z.tuple([
        z
          .array(
            z.object({
              bookNumber: z.number(),
              bookName: z.string(),
              chapter: z.number(),
              start: z.number().optional(),
              end: z.number().optional()
            })
          )
          .max(50)
      ])
    )
  )

  ipcMain.handle(
    'bible:deleteFavorite',
    wrapHandler(async (id: string) => deleteFavoriteScripture(id), z.tuple([idSchema]))
  )

  ipcMain.handle(
    'bible:parseReference',
    wrapHandler(
      async (input: string, languageTag?: string | null, mode?: 'typed' | 'spoken' | 'auto') =>
        parseScriptureReferenceQuery(input, languageTag, mode ?? 'auto'),
      z.tuple([
        z.string(),
        z.string().nullable().optional(),
        z.enum(['typed', 'spoken', 'auto']).optional()
      ])
    )
  )
}
