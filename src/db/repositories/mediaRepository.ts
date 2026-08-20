import { eq, and, isNull, desc, or, like } from 'drizzle-orm'
import { getDb } from '../db'
import { media, mediaFolders } from '../schema'

export interface MediaFolderInfo {
  id: string
  name: string
  parentId: string | null
  mediaType: string // 'image' | 'video' | 'audio' | 'background'
  createdAt: Date
  updatedAt: Date
}

export interface MediaInfo {
  id: string
  title: string
  filePath: string
  mediaType: string // 'image' | 'video' | 'audio' | 'background'
  folderId: string | null
  thumbnailPath?: string | null
  duration?: number | null
  width?: number | null
  height?: number | null
  loop?: number | null
  preload?: string | null
  isFavorite?: boolean
  audioTopologyJson?: string | null
  contentFingerprint?: string | null
  audioProbeError?: string | null
  createdAt: Date
  updatedAt: Date
}

export async function getAllMedia(): Promise<MediaInfo[]> {
  const db = getDb()
  return db.select().from(media).all() as MediaInfo[]
}

export async function getMediaById(id: string): Promise<MediaInfo | null> {
  const db = getDb()
  const mediaItem = await db.select().from(media).where(eq(media.id, id)).get()
  return (mediaItem || null) as MediaInfo | null
}

export async function createMedia(mediaData: MediaInfo): Promise<void> {
  const db = getDb()
  await db.insert(media).values(mediaData).run()
}

export async function updateMedia(
  id: string,
  mediaData: Partial<Omit<MediaInfo, 'id' | 'createdAt'>>
): Promise<void> {
  const db = getDb()
  await db.update(media).set(mediaData).where(eq(media.id, id)).run()
}

export async function deleteMedia(id: string): Promise<void> {
  const db = getDb()
  await db.delete(media).where(eq(media.id, id)).run()
}

// Logical folders and hierarchical folder structures

export async function getFolderContents(
  mediaType: string,
  folderId: string | null
): Promise<{ folders: MediaFolderInfo[]; items: MediaInfo[] }> {
  const db = getDb()

  const foldersCond = folderId
    ? and(eq(mediaFolders.mediaType, mediaType), eq(mediaFolders.parentId, folderId))
    : and(eq(mediaFolders.mediaType, mediaType), isNull(mediaFolders.parentId))

  const itemsCond = folderId
    ? and(eq(media.mediaType, mediaType), eq(media.folderId, folderId))
    : and(eq(media.mediaType, mediaType), isNull(media.folderId))

  const foldersResult = db.select().from(mediaFolders).where(foldersCond).all()
  const itemsResult = db.select().from(media).where(itemsCond).all()

  return {
    folders: foldersResult as MediaFolderInfo[],
    items: itemsResult as MediaInfo[]
  }
}

export async function createFolder(folderData: MediaFolderInfo): Promise<void> {
  const db = getDb()
  await db.insert(mediaFolders).values(folderData).run()
}

export async function getFolderById(id: string): Promise<MediaFolderInfo | null> {
  const db = getDb()
  const folder = await db.select().from(mediaFolders).where(eq(mediaFolders.id, id)).get()
  return (folder || null) as MediaFolderInfo | null
}

export async function renameFolder(id: string, name: string): Promise<void> {
  const db = getDb()
  await db
    .update(mediaFolders)
    .set({ name, updatedAt: new Date() })
    .where(eq(mediaFolders.id, id))
    .run()
}

export async function deleteFolder(id: string): Promise<void> {
  const db = getDb()
  await db.delete(mediaFolders).where(eq(mediaFolders.id, id)).run()
}

export async function getSubfolders(parentId: string): Promise<MediaFolderInfo[]> {
  const db = getDb()
  return db
    .select()
    .from(mediaFolders)
    .where(eq(mediaFolders.parentId, parentId))
    .all() as MediaFolderInfo[]
}

export async function getItemsInFolder(folderId: string): Promise<MediaInfo[]> {
  const db = getDb()
  return db.select().from(media).where(eq(media.folderId, folderId)).all() as MediaInfo[]
}

export async function getRecentMedia(limit: number): Promise<MediaInfo[]> {
  const db = getDb()
  return db.select().from(media).orderBy(desc(media.createdAt)).limit(limit).all() as MediaInfo[]
}

/** Title / path substring search across the whole media library */
export async function searchMedia(query: string, limit = 20): Promise<MediaInfo[]> {
  const db = getDb()
  const trimmed = query.trim()
  if (!trimmed) return []

  const pattern = `%${trimmed}%`
  return db
    .select()
    .from(media)
    .where(or(like(media.title, pattern), like(media.filePath, pattern)))
    .orderBy(desc(media.updatedAt))
    .limit(limit)
    .all() as MediaInfo[]
}
