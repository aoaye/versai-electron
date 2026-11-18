import { ipcMain, dialog, app } from 'electron'
import fs from 'fs/promises'
import path from 'path'
import { z } from 'zod'
import {
  getAllMedia,
  getFolderContents,
  createFolder,
  renameFolder,
  deleteFolder,
  getSubfolders,
  getItemsInFolder,
  getRecentMedia,
  createMedia,
  deleteMedia,
  getMediaById,
  updateMedia,
  searchMedia,
  MediaFolderInfo,
  MediaInfo
} from '../../../db/repositories/mediaRepository'
import {
  logItemUsage,
  getRecentlyUsedMedia,
  getMostUsedMedia,
  getFavoriteMedia,
  toggleMediaFavorite
} from '../../../db/repositories/usageRepository'
import { processMediaFile } from '../../../media/ffmpegService'
import { topologyFieldsFromProbe } from '../../../db/repositories/mediaTopology'
import {
  parseAudioTopologyJson,
  serializeAudioTopology,
  updateChannelLabel,
  updateChannelRole,
  audioTopologySchema,
  asAudioTopology,
  type AudioChannelRole
} from '../../../shared/audioTopology'
import { log } from '../../diagnostics/logger'
import { getMainWindow } from '../../windowManager'
import { wrapHandler } from '../wrapHandler'
import { idSchema, pathSchema } from '../schemas'

async function deleteFolderRecursive(folderId: string): Promise<void> {
  const items = await getItemsInFolder(folderId)
  for (const item of items) {
    try {
      await fs.unlink(item.filePath)
    } catch (e) {
      console.warn(`Failed to delete file ${item.filePath} in recursive folder deletion:`, e)
    }
    await deleteMedia(item.id)
  }

  const subfolders = await getSubfolders(folderId)
  for (const sub of subfolders) {
    await deleteFolderRecursive(sub.id)
  }

  await deleteFolder(folderId)
}

export function registerMediaHandlers(): void {
  ipcMain.handle(
    'media:getCategoryContents',
    wrapHandler(
      async (mediaType: 'image' | 'video' | 'audio' | 'background', folderId: string | null) =>
        getFolderContents(mediaType, folderId)
    )
  )

  ipcMain.handle(
    'media:createFolder',
    wrapHandler(
      async (
        name: string,
        mediaType: 'image' | 'video' | 'audio' | 'background',
        parentId: string | null
      ) => {
        const id = `folder-${mediaType}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
        const folderData: MediaFolderInfo = {
          id,
          name,
          parentId,
          mediaType,
          createdAt: new Date(),
          updatedAt: new Date()
        }
        await createFolder(folderData)
        return folderData
      }
    )
  )

  ipcMain.handle(
    'media:deleteFolder',
    wrapHandler(async (folderId: string) => deleteFolderRecursive(folderId), z.tuple([idSchema]))
  )

  ipcMain.handle(
    'media:renameFolder',
    wrapHandler(
      async (id: string, name: string) => renameFolder(id, name),
      z.tuple([idSchema, z.string().min(1)])
    )
  )

  ipcMain.handle(
    'media:importFiles',
    wrapHandler(
      async (mediaType: 'image' | 'video' | 'audio' | 'background', folderId: string | null) => {
        try {
          const filters: { name: string; extensions: string[] }[] = []
          if (mediaType === 'image') {
            filters.push({
              name: 'Images',
              extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp']
            })
          } else if (mediaType === 'video') {
            filters.push({ name: 'Videos', extensions: ['mp4', 'webm', 'mkv', 'avi', 'mov'] })
          } else if (mediaType === 'audio') {
            filters.push({ name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'm4a'] })
          } else if (mediaType === 'background') {
            filters.push({
              name: 'Motion Backgrounds',
              extensions: ['mp4', 'webm', 'mov', 'png', 'jpg', 'jpeg']
            })
          }

          const mainWin = getMainWindow()
          const result = await dialog.showOpenDialog(mainWin!, {
            properties: ['openFile', 'multiSelections'],
            filters
          })

          if (result.canceled || result.filePaths.length === 0) {
            return [] as MediaInfo[]
          }

          const outputDir = path.join(app.getPath('userData'), 'media', 'uploads')
          const thumbnailDir = path.join(app.getPath('userData'), 'media', 'thumbnails')
          await fs.mkdir(outputDir, { recursive: true })
          await fs.mkdir(thumbnailDir, { recursive: true })

          const total = result.filePaths.length
          const importedItems: MediaInfo[] = []

          for (let i = 0; i < total; i++) {
            const filePath = result.filePaths[i]
            const ext = path.extname(filePath)
            const baseName = path.basename(filePath, ext)
            const id = `media-${mediaType}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
            const localFileName = `${id}${ext}`
            const localFilePath = path.join(outputDir, localFileName)

            const progressPct = Math.round(((i + 0.3) / total) * 100)
            mainWin?.webContents.send('media:importProgress', {
              current: i + 1,
              total,
              fileName: baseName,
              phase: 'copying',
              progress: progressPct
            })

            await fs.copyFile(filePath, localFilePath)

            mainWin?.webContents.send('media:importProgress', {
              current: i + 1,
              total,
              fileName: baseName,
              phase: 'processing',
              progress: Math.round(((i + 0.7) / total) * 100)
            })

            const { metadata, thumbnailPath } = await processMediaFile(
              localFilePath,
              mediaType,
              thumbnailDir,
              id
            )

            const topologyFields = topologyFieldsFromProbe(metadata, null, null)

            const mediaData: MediaInfo = {
              id,
              title: baseName,
              filePath: localFilePath,
              mediaType,
              folderId,
              thumbnailPath: thumbnailPath ?? null,
              duration: metadata.duration,
              width: metadata.width,
              height: metadata.height,
              loop: mediaType === 'background' ? 1 : 0,
              preload: 'auto',
              audioTopologyJson: topologyFields.audioTopologyJson,
              contentFingerprint: topologyFields.contentFingerprint,
              audioProbeError: topologyFields.audioProbeError,
              createdAt: new Date(),
              updatedAt: new Date()
            }

            await createMedia(mediaData)
            importedItems.push(mediaData)

            mainWin?.webContents.send('media:importProgress', {
              current: i + 1,
              total,
              fileName: baseName,
              phase: 'done',
              progress: Math.round(((i + 1) / total) * 100)
            })
          }

          mainWin?.webContents.send('media:importProgress', {
            current: total,
            total,
            fileName: '',
            phase: 'complete',
            progress: 100
          })

          return importedItems
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : String(error)
          void log.error('media', 'Media importFiles failed', { message, mediaType })
          throw error
        }
      }
    )
  )

  ipcMain.handle(
    'media:importFromPaths',
    wrapHandler(
      async (
        filePaths: string[],
        targetMediaType?: 'image' | 'video' | 'audio' | 'background',
        folderId: string | null = null
      ) => {
        try {
          if (!filePaths || filePaths.length === 0) {
            return [] as MediaInfo[]
          }

          const outputDir = path.join(app.getPath('userData'), 'media', 'uploads')
          const thumbnailDir = path.join(app.getPath('userData'), 'media', 'thumbnails')
          await fs.mkdir(outputDir, { recursive: true })
          await fs.mkdir(thumbnailDir, { recursive: true })

          const total = filePaths.length
          const importedItems: MediaInfo[] = []
          const mainWin = getMainWindow()

          for (let i = 0; i < total; i++) {
            const filePath = filePaths[i]
            try {
              const stat = await fs.stat(filePath)
              if (!stat.isFile()) continue
            } catch {
              continue
            }

            const ext = path.extname(filePath).toLowerCase()
            const baseName = path.basename(filePath, ext)

            let mediaType: 'image' | 'video' | 'audio' | 'background'
            if (targetMediaType) {
              mediaType = targetMediaType
            } else if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp'].includes(ext)) {
              mediaType = 'image'
            } else if (['.mp3', '.wav', '.ogg', '.m4a'].includes(ext)) {
              mediaType = 'audio'
            } else {
              mediaType = 'video'
            }

            const id = `media-${mediaType}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
            const localFileName = `${id}${ext}`
            const localFilePath = path.join(outputDir, localFileName)

            mainWin?.webContents.send('media:importProgress', {
              current: i + 1,
              total,
              fileName: baseName,
              phase: 'copying',
              progress: Math.round(((i + 0.3) / total) * 100)
            })

            await fs.copyFile(filePath, localFilePath)

            mainWin?.webContents.send('media:importProgress', {
              current: i + 1,
              total,
              fileName: baseName,
              phase: 'processing',
              progress: Math.round(((i + 0.7) / total) * 100)
            })

            const { metadata, thumbnailPath } = await processMediaFile(
              localFilePath,
              mediaType,
              thumbnailDir,
              id
            )

            const topologyFields = topologyFieldsFromProbe(metadata, null, null)

            const mediaData: MediaInfo = {
              id,
              title: baseName,
              filePath: localFilePath,
              mediaType,
              folderId: folderId ?? null,
              thumbnailPath: thumbnailPath ?? null,
              duration: metadata.duration,
              width: metadata.width,
              height: metadata.height,
              loop: mediaType === 'background' ? 1 : 0,
              preload: 'auto',
              audioTopologyJson: topologyFields.audioTopologyJson,
              contentFingerprint: topologyFields.contentFingerprint,
              audioProbeError: topologyFields.audioProbeError,
              createdAt: new Date(),
              updatedAt: new Date()
            }

            await createMedia(mediaData)
            importedItems.push(mediaData)

            mainWin?.webContents.send('media:importProgress', {
              current: i + 1,
              total,
              fileName: baseName,
              phase: 'done',
              progress: Math.round(((i + 1) / total) * 100)
            })
          }

          mainWin?.webContents.send('media:importProgress', {
            current: total,
            total,
            fileName: '',
            phase: 'complete',
            progress: 100
          })

          return importedItems
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : String(error)
          void log.error('media', 'Media importFromPaths failed', { message })
          throw error
        }
      },
      z.tuple([z.array(pathSchema)])
    )
  )

  ipcMain.handle(
    'media:deleteItem',
    wrapHandler(
      async (id: string) => {
        const mediaItem = await getMediaById(id)
        if (mediaItem) {
          try {
            await fs.unlink(mediaItem.filePath)
          } catch (e) {
            console.warn(`Failed to delete physical file ${mediaItem.filePath}:`, e)
          }
          if (mediaItem.thumbnailPath) {
            try {
              await fs.unlink(mediaItem.thumbnailPath)
            } catch (e) {
              console.warn(`Failed to delete thumbnail ${mediaItem.thumbnailPath}:`, e)
            }
          }
          await deleteMedia(id)
        }
      },
      z.tuple([idSchema])
    )
  )

  ipcMain.handle(
    'media:renameItem',
    wrapHandler(
      async (id: string, title: string) => updateMedia(id, { title }),
      z.tuple([idSchema, z.string().min(1)])
    )
  )

  ipcMain.handle(
    'media:updateOptions',
    wrapHandler(
      async (id: string, loop: boolean, preload: 'auto' | 'metadata' | 'none') => {
        await updateMedia(id, {
          loop: loop ? 1 : 0,
          preload
        })
      },
      z.tuple([idSchema, z.boolean(), z.enum(['auto', 'metadata', 'none'])])
    )
  )

  ipcMain.handle(
    'media:updateAudioTopology',
    wrapHandler(
      async (id: string, topologyJson: string) => {
        const mediaItem = await getMediaById(id)
        if (!mediaItem) {
          throw new Error('Media item not found')
        }
        const parsed = audioTopologySchema.safeParse(JSON.parse(topologyJson))
        if (!parsed.success) {
          throw new Error(`Invalid audio topology: ${parsed.error.message}`)
        }
        await updateMedia(id, {
          audioTopologyJson: serializeAudioTopology(asAudioTopology(parsed.data)),
          updatedAt: new Date()
        })
        return (await getMediaById(id)) as MediaInfo
      },
      z.tuple([idSchema, z.string().min(2)])
    )
  )

  ipcMain.handle(
    'media:updateAudioChannel',
    wrapHandler(
      async (id: string, channelId: string, patch: { name?: string; role?: string }) => {
        const mediaItem = await getMediaById(id)
        if (!mediaItem) {
          throw new Error('Media item not found')
        }
        const topology = parseAudioTopologyJson(mediaItem.audioTopologyJson)
        if (!topology) {
          throw new Error('Media has no audio topology to update')
        }
        let next = topology
        if (typeof patch.name === 'string') {
          next = updateChannelLabel(next, channelId, patch.name)
        }
        if (typeof patch.role === 'string') {
          next = updateChannelRole(next, channelId, patch.role as AudioChannelRole)
        }
        await updateMedia(id, {
          audioTopologyJson: serializeAudioTopology(next),
          updatedAt: new Date()
        })
        return (await getMediaById(id)) as MediaInfo
      },
      z.tuple([
        idSchema,
        z.string().min(1),
        z.object({
          name: z.string().optional(),
          role: z.string().optional()
        })
      ])
    )
  )

  ipcMain.handle(
    'media:getRecent',
    wrapHandler(async (limit: number) => getRecentMedia(limit), z.tuple([z.number()]))
  )

  ipcMain.handle(
    'media:search',
    wrapHandler(async (query: string, limit?: number) => searchMedia(query, limit ?? 20))
  )

  ipcMain.handle(
    'media:toggleFavorite',
    wrapHandler(async (id: string) => toggleMediaFavorite(id), z.tuple([idSchema]))
  )

  ipcMain.handle(
    'media:logUsage',
    wrapHandler(async (id: string) => logItemUsage('media', id), z.tuple([idSchema]))
  )

  ipcMain.handle(
    'media:getRecentUsed',
    wrapHandler(async (limit?: number) => getRecentlyUsedMedia(limit ?? 12))
  )

  ipcMain.handle(
    'media:getMostUsed',
    wrapHandler(async (limit?: number) => getMostUsedMedia(limit ?? 12))
  )

  ipcMain.handle(
    'media:getFavorites',
    wrapHandler(async (limit?: number) => getFavoriteMedia(limit ?? 50))
  )

  ipcMain.handle(
    'media:reprocessMetadata',
    wrapHandler(
      async (id: string) => {
        const mediaItem = await getMediaById(id)
        if (!mediaItem) {
          return { success: false, error: { message: 'Media item not found' } }
        }

        const thumbnailDir = path.join(app.getPath('userData'), 'media', 'thumbnails')
        await fs.mkdir(thumbnailDir, { recursive: true })

        const { metadata, thumbnailPath } = await processMediaFile(
          mediaItem.filePath,
          mediaItem.mediaType as 'image' | 'video' | 'audio' | 'background',
          thumbnailDir,
          id
        )

        const topologyFields = topologyFieldsFromProbe(
          metadata,
          mediaItem.audioTopologyJson,
          mediaItem.contentFingerprint
        )

        await updateMedia(id, {
          thumbnailPath: thumbnailPath ?? mediaItem.thumbnailPath,
          duration: metadata.duration,
          width: metadata.width,
          height: metadata.height,
          audioTopologyJson: topologyFields.audioTopologyJson,
          contentFingerprint: topologyFields.contentFingerprint,
          audioProbeError: topologyFields.audioProbeError,
          updatedAt: new Date()
        })

        const updated = await getMediaById(id)
        return updated as MediaInfo
      },
      z.tuple([idSchema])
    )
  )

  ipcMain.handle(
    'media:reprocessMissingThumbnails',
    wrapHandler(async () => {
      const allMedia = await getAllMedia()
      const itemsToProcess = allMedia.filter(
        (m) =>
          (m.mediaType === 'video' || m.mediaType === 'background' || m.mediaType === 'image') &&
          (!m.thumbnailPath || m.duration === null || m.width === null)
      )

      if (itemsToProcess.length === 0) {
        return { reprocessedCount: 0 }
      }

      const thumbnailDir = path.join(app.getPath('userData'), 'media', 'thumbnails')
      await fs.mkdir(thumbnailDir, { recursive: true })

      let reprocessedCount = 0
      for (const item of itemsToProcess) {
        try {
          await fs.access(item.filePath)
          const { metadata, thumbnailPath } = await processMediaFile(
            item.filePath,
            item.mediaType as 'image' | 'video' | 'audio' | 'background',
            thumbnailDir,
            item.id
          )

          const topologyFields = topologyFieldsFromProbe(
            metadata,
            item.audioTopologyJson,
            item.contentFingerprint
          )

          await updateMedia(item.id, {
            thumbnailPath: thumbnailPath ?? item.thumbnailPath,
            duration: metadata.duration ?? item.duration,
            width: metadata.width ?? item.width,
            height: metadata.height ?? item.height,
            audioTopologyJson: topologyFields.audioTopologyJson,
            contentFingerprint: topologyFields.contentFingerprint,
            audioProbeError: topologyFields.audioProbeError,
            updatedAt: new Date()
          })
          reprocessedCount++
        } catch (e) {
          console.warn(`Failed to reprocess metadata for media item ${item.id}:`, e)
        }
      }

      return { reprocessedCount }
    })
  )

  ipcMain.handle(
    'media:checkMissing',
    wrapHandler(async () => {
      const allMedia = await getAllMedia()
      const missingIds: string[] = []
      for (const item of allMedia) {
        try {
          await fs.access(item.filePath)
        } catch {
          missingIds.push(item.id)
        }
      }
      return { missingIds }
    })
  )

  ipcMain.handle(
    'media:relinkFile',
    wrapHandler(
      async (id: string, newPath: string) => {
        const mediaItem = await getMediaById(id)
        if (!mediaItem) {
          return { success: false, error: { message: 'Media item not found' } }
        }
        try {
          await fs.access(newPath)
        } catch {
          return { success: false, error: { message: 'Selected file does not exist on disk' } }
        }

        const thumbnailDir = path.join(app.getPath('userData'), 'media', 'thumbnails')
        await fs.mkdir(thumbnailDir, { recursive: true })

        const { metadata, thumbnailPath } = await processMediaFile(
          newPath,
          mediaItem.mediaType as 'image' | 'video' | 'audio' | 'background',
          thumbnailDir,
          id
        )

        const topologyFields = topologyFieldsFromProbe(
          metadata,
          mediaItem.audioTopologyJson,
          mediaItem.contentFingerprint
        )

        await updateMedia(id, {
          filePath: newPath,
          thumbnailPath: thumbnailPath ?? mediaItem.thumbnailPath,
          duration: metadata.duration,
          width: metadata.width,
          height: metadata.height,
          audioTopologyJson: topologyFields.audioTopologyJson,
          contentFingerprint: topologyFields.contentFingerprint,
          audioProbeError: topologyFields.audioProbeError,
          updatedAt: new Date()
        })

        const updated = await getMediaById(id)
        return updated as MediaInfo
      },
      z.tuple([idSchema, pathSchema])
    )
  )

  ipcMain.handle(
    'media:autoRelinkFolder',
    wrapHandler(
      async (folderPath?: string) => {
        let targetDir = folderPath
        if (!targetDir) {
          const result = await dialog.showOpenDialog({
            properties: ['openDirectory'],
            title: 'Select Directory to Search for Missing Media'
          })
          if (result.canceled || result.filePaths.length === 0) {
            return { relinkedCount: 0, relinkedItems: [] }
          }
          targetDir = result.filePaths[0]
        }

        const allMedia = await getAllMedia()
        const missingItems: MediaInfo[] = []
        for (const item of allMedia) {
          try {
            await fs.access(item.filePath)
          } catch {
            missingItems.push(item)
          }
        }

        if (missingItems.length === 0) {
          return { relinkedCount: 0, relinkedItems: [] }
        }

        const fileMap = new Map<string, string>()
        async function scanDir(dir: string): Promise<void> {
          try {
            const entries = await fs.readdir(dir, { withFileTypes: true })
            for (const entry of entries) {
              const fullPath = path.join(dir, entry.name)
              if (entry.isDirectory()) {
                await scanDir(fullPath)
              } else if (entry.isFile()) {
                fileMap.set(entry.name.toLowerCase(), fullPath)
              }
            }
          } catch (e) {
            console.warn(`Failed to read directory ${dir}:`, e)
          }
        }

        await scanDir(targetDir)

        let relinkedCount = 0
        const relinkedItems: Array<{ id: string; oldPath: string; newPath: string }> = []
        const thumbnailDir = path.join(app.getPath('userData'), 'media', 'thumbnails')
        await fs.mkdir(thumbnailDir, { recursive: true })

        for (const item of missingItems) {
          const baseName = path.basename(item.filePath).toLowerCase()
          const matchedPath = fileMap.get(baseName)
          if (matchedPath) {
            const { metadata, thumbnailPath } = await processMediaFile(
              matchedPath,
              item.mediaType as 'image' | 'video' | 'audio' | 'background',
              thumbnailDir,
              item.id
            )
            const topologyFields = topologyFieldsFromProbe(
              metadata,
              item.audioTopologyJson,
              item.contentFingerprint
            )
            await updateMedia(item.id, {
              filePath: matchedPath,
              thumbnailPath: thumbnailPath ?? item.thumbnailPath,
              duration: metadata.duration,
              width: metadata.width,
              height: metadata.height,
              audioTopologyJson: topologyFields.audioTopologyJson,
              contentFingerprint: topologyFields.contentFingerprint,
              audioProbeError: topologyFields.audioProbeError,
              updatedAt: new Date()
            })
            relinkedItems.push({ id: item.id, oldPath: item.filePath, newPath: matchedPath })
            relinkedCount++
          }
        }

        return { relinkedCount, relinkedItems }
      },
      z.tuple([pathSchema.optional()])
    )
  )
}
