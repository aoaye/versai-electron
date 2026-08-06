import { count, desc, eq, sql } from 'drizzle-orm'
import { getDb } from '../db'
import { media, recentItems, slides, songs } from '../schema'
import type { MediaInfo } from './mediaRepository'
import type { SlideInfo } from './slideRepository'

export type UsageItemType = 'song' | 'media' | 'slide' | 'service'

/**
 * Log content usage for recent / frequent ranking (VRS-061).
 */
export async function logItemUsage(itemType: UsageItemType, itemId: string): Promise<void> {
  const db = getDb()
  const id = `recent-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`
  await db
    .insert(recentItems)
    .values({
      id,
      itemType,
      itemId,
      openedAt: new Date()
    })
    .run()
}

export async function getRecentlyUsedMedia(limit = 12): Promise<MediaInfo[]> {
  const db = getDb()
  const rows = await db
    .select({
      item: media,
      latestOpened: sql<number>`MAX(${recentItems.openedAt})`
    })
    .from(recentItems)
    .innerJoin(media, eq(recentItems.itemId, media.id))
    .where(eq(recentItems.itemType, 'media'))
    .groupBy(media.id)
    .orderBy(desc(sql`MAX(${recentItems.openedAt})`))
    .limit(limit)
    .all()

  return rows.map((r) => r.item as MediaInfo)
}

export async function getMostUsedMedia(limit = 12): Promise<MediaInfo[]> {
  const db = getDb()
  const rows = await db
    .select({
      item: media,
      useCount: count()
    })
    .from(recentItems)
    .innerJoin(media, eq(recentItems.itemId, media.id))
    .where(eq(recentItems.itemType, 'media'))
    .groupBy(media.id)
    .orderBy(desc(count()))
    .limit(limit)
    .all()

  return rows.map((r) => r.item as MediaInfo)
}

export async function getFavoriteMedia(limit = 50): Promise<MediaInfo[]> {
  const db = getDb()
  return db
    .select()
    .from(media)
    .where(eq(media.isFavorite, true))
    .orderBy(desc(media.updatedAt))
    .limit(limit)
    .all() as MediaInfo[]
}

export async function toggleMediaFavorite(id: string): Promise<void> {
  const db = getDb()
  const row = await db
    .select({ isFavorite: media.isFavorite })
    .from(media)
    .where(eq(media.id, id))
    .get()
  if (!row) return
  await db
    .update(media)
    .set({ isFavorite: !row.isFavorite, updatedAt: new Date() })
    .where(eq(media.id, id))
    .run()
}

export async function getRecentlyUsedSlides(limit = 12): Promise<SlideInfo[]> {
  const db = getDb()
  const rows = await db
    .select({
      item: slides,
      latestOpened: sql<number>`MAX(${recentItems.openedAt})`
    })
    .from(recentItems)
    .innerJoin(slides, eq(recentItems.itemId, slides.id))
    .where(eq(recentItems.itemType, 'slide'))
    .groupBy(slides.id)
    .orderBy(desc(sql`MAX(${recentItems.openedAt})`))
    .limit(limit)
    .all()

  return rows.map((r) => r.item as SlideInfo)
}

export async function getMostUsedSlides(limit = 12): Promise<SlideInfo[]> {
  const db = getDb()
  const rows = await db
    .select({
      item: slides,
      useCount: count()
    })
    .from(recentItems)
    .innerJoin(slides, eq(recentItems.itemId, slides.id))
    .where(eq(recentItems.itemType, 'slide'))
    .groupBy(slides.id)
    .orderBy(desc(count()))
    .limit(limit)
    .all()

  return rows.map((r) => r.item as SlideInfo)
}

export async function getFavoriteSlides(limit = 50): Promise<SlideInfo[]> {
  const db = getDb()
  return db
    .select()
    .from(slides)
    .where(eq(slides.isFavorite, true))
    .orderBy(desc(slides.updatedAt))
    .limit(limit)
    .all() as SlideInfo[]
}

export async function toggleSlideFavorite(id: string): Promise<void> {
  const db = getDb()
  const row = await db
    .select({ isFavorite: slides.isFavorite })
    .from(slides)
    .where(eq(slides.id, id))
    .get()
  if (!row) return
  await db
    .update(slides)
    .set({ isFavorite: !row.isFavorite, updatedAt: new Date() })
    .where(eq(slides.id, id))
    .run()
}

/** Top frequent / favorite songs for empty-service starter suggestions. */
export async function getSuggestedStarterSongIds(limit = 5): Promise<string[]> {
  const db = getDb()
  const rows = await db
    .select({
      songId: songs.id,
      useCount: count()
    })
    .from(recentItems)
    .innerJoin(songs, eq(recentItems.itemId, songs.id))
    .where(eq(recentItems.itemType, 'song'))
    .groupBy(songs.id)
    .orderBy(desc(count()))
    .limit(limit)
    .all()

  if (rows.length > 0) return rows.map((r) => r.songId)

  const favs = await db
    .select({ id: songs.id })
    .from(songs)
    .where(eq(songs.isFavorite, true))
    .limit(limit)
    .all()
  return favs.map((f) => f.id)
}
