import { eq } from 'drizzle-orm'
import { getDb } from '../db'
import { media } from '../schema'

export interface MediaInfo {
  id: string
  title: string
  filePath: string
  mediaType: string // 'image' | 'video' | 'audio' | 'background'
  createdAt: Date
  updatedAt: Date
}

export async function getAllMedia(): Promise<MediaInfo[]> {
  const db = getDb()
  return db.select().from(media).all()
}

export async function getMediaById(id: string): Promise<MediaInfo | null> {
  const db = getDb()
  const mediaItem = await db.select().from(media).where(eq(media.id, id)).get()
  return mediaItem || null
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
