import { eq, desc, sql, count } from 'drizzle-orm'
import { getDb } from '../db'
import { songs, tags, songTags, recentItems } from '../schema'

export interface SongTagInfo {
  id: string
  name: string
  createdAt: Date
}

export interface SongWithTags {
  id: string
  title: string
  artist: string | null
  composer: string | null
  lyrics: string | null
  verseArrangement: string | null
  isFavorite: boolean
  createdAt: Date
  updatedAt: Date
  tags: SongTagInfo[]
}

/**
 * Fetch all songs in the database, including their associated tags.
 * Performance: Uses a join query to prevent N+1 select queries.
 */
export async function getAllSongs(): Promise<SongWithTags[]> {
  const db = getDb()
  const allSongs = await db.select().from(songs).all()

  // Fetch all song-tag mappings in a single step
  const allMappings = await db
    .select({
      songId: songTags.songId,
      tag: {
        id: tags.id,
        name: tags.name,
        createdAt: tags.createdAt
      }
    })
    .from(songTags)
    .innerJoin(tags, eq(songTags.tagId, tags.id))
    .all()

  // Group associated tags by songId
  const mappingsBySongId = allMappings.reduce<Record<string, SongTagInfo[]>>((acc, mapping) => {
    if (!acc[mapping.songId]) {
      acc[mapping.songId] = []
    }
    acc[mapping.songId].push(mapping.tag)
    return acc
  }, {})

  return allSongs.map((song) => ({
    ...song,
    tags: mappingsBySongId[song.id] || []
  }))
}

/**
 * Fetch a single song with its tags by ID.
 */
export async function getSongById(id: string): Promise<SongWithTags | null> {
  const db = getDb()
  const song = await db.select().from(songs).where(eq(songs.id, id)).get()
  if (!song) return null

  const associatedTags = await db
    .select({
      id: tags.id,
      name: tags.name,
      createdAt: tags.createdAt
    })
    .from(songTags)
    .innerJoin(tags, eq(songTags.tagId, tags.id))
    .where(eq(songTags.songId, id))
    .all()

  return {
    ...song,
    tags: associatedTags
  }
}

/**
 * Create a new song, automatically generating or linking tags.
 */
export async function createSong(
  songData: {
    id: string
    title: string
    artist?: string | null
    composer?: string | null
    lyrics?: string | null
    verseArrangement?: string | null
    isFavorite?: boolean
    createdAt: Date
    updatedAt: Date
  },
  tagNames: string[] = []
): Promise<void> {
  const db = getDb()

  db.transaction((tx) => {
    tx.insert(songs)
      .values({
        ...songData,
        isFavorite: songData.isFavorite ?? false
      })
      .run()

    for (const tagName of tagNames) {
      let tag = tx.select().from(tags).where(eq(tags.name, tagName)).get()
      if (!tag) {
        const tagId = `tag-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`
        const newTag = {
          id: tagId,
          name: tagName,
          createdAt: new Date()
        }
        tx.insert(tags).values(newTag).run()
        tag = newTag
      }

      tx.insert(songTags)
        .values({
          songId: songData.id,
          tagId: tag.id
        })
        .run()
    }
  })
}

/**
 * Update song data and associated tags.
 */
export async function updateSong(
  id: string,
  songData: Partial<{
    title: string
    artist: string | null
    composer: string | null
    lyrics: string | null
    verseArrangement: string | null
    isFavorite: boolean
    updatedAt: Date
  }>,
  tagNames?: string[]
): Promise<void> {
  const db = getDb()

  db.transaction((tx) => {
    if (Object.keys(songData).length > 0) {
      tx.update(songs).set(songData).where(eq(songs.id, id)).run()
    }

    if (tagNames !== undefined) {
      // Remove previous mapping links
      tx.delete(songTags).where(eq(songTags.songId, id)).run()

      for (const tagName of tagNames) {
        let tag = tx.select().from(tags).where(eq(tags.name, tagName)).get()
        if (!tag) {
          const tagId = `tag-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`
          const newTag = {
            id: tagId,
            name: tagName,
            createdAt: new Date()
          }
          tx.insert(tags).values(newTag).run()
          tag = newTag
        }

        tx.insert(songTags)
          .values({
            songId: id,
            tagId: tag.id
          })
          .run()
      }
    }
  })
}

/**
 * Delete a song from the database.
 */
export async function deleteSong(id: string): Promise<void> {
  const db = getDb()
  await db.delete(songs).where(eq(songs.id, id)).run()
}

/**
 * Toggle the favorite status of a song.
 */
export async function toggleSongFavorite(id: string): Promise<void> {
  const db = getDb()
  const song = await db
    .select({ isFavorite: songs.isFavorite })
    .from(songs)
    .where(eq(songs.id, id))
    .get()
  if (!song) return
  await db.update(songs).set({ isFavorite: !song.isFavorite }).where(eq(songs.id, id)).run()
}

/**
 * Log when a song is used (e.g. presented or opened).
 */
export async function logSongUsage(songId: string): Promise<void> {
  const db = getDb()
  const id = `recent-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`
  await db
    .insert(recentItems)
    .values({
      id,
      itemType: 'song',
      itemId: songId,
      openedAt: new Date()
    })
    .run()
}

/**
 * Helper to fetch tags for a list of song IDs.
 */
async function getTagsForSongs(songIds: string[]): Promise<Record<string, SongTagInfo[]>> {
  if (songIds.length === 0) return {}
  const db = getDb()
  const allMappings = await db
    .select({
      songId: songTags.songId,
      tag: {
        id: tags.id,
        name: tags.name,
        createdAt: tags.createdAt
      }
    })
    .from(songTags)
    .innerJoin(tags, eq(songTags.tagId, tags.id))
    .all()

  return allMappings.reduce<Record<string, SongTagInfo[]>>((acc, mapping) => {
    if (songIds.includes(mapping.songId)) {
      if (!acc[mapping.songId]) {
        acc[mapping.songId] = []
      }
      acc[mapping.songId].push(mapping.tag)
    }
    return acc
  }, {})
}

/**
 * Get recently used songs.
 */
export async function getRecentSongs(limit = 10): Promise<SongWithTags[]> {
  const db = getDb()

  // Find unique songs ordered by latest opened_at in recent_items
  const recentRows = await db
    .select({
      song: songs,
      latestOpened: sql<number>`MAX(${recentItems.openedAt})`
    })
    .from(recentItems)
    .innerJoin(songs, eq(recentItems.itemId, songs.id))
    .where(eq(recentItems.itemType, 'song'))
    .groupBy(songs.id)
    .orderBy(desc(sql`MAX(${recentItems.openedAt})`))
    .limit(limit)
    .all()

  const songIds = recentRows.map((r) => r.song.id)
  const tagMappings = await getTagsForSongs(songIds)

  return recentRows.map((r) => ({
    ...r.song,
    tags: tagMappings[r.song.id] || []
  }))
}

/**
 * Get most frequently used songs.
 */
export async function getMostUsedSongs(limit = 10): Promise<SongWithTags[]> {
  const db = getDb()

  const mostUsedRows = await db
    .select({
      song: songs,
      useCount: count()
    })
    .from(recentItems)
    .innerJoin(songs, eq(recentItems.itemId, songs.id))
    .where(eq(recentItems.itemType, 'song'))
    .groupBy(songs.id)
    .orderBy(desc(count()))
    .limit(limit)
    .all()

  const songIds = mostUsedRows.map((r) => r.song.id)
  const tagMappings = await getTagsForSongs(songIds)

  return mostUsedRows.map((r) => ({
    ...r.song,
    tags: tagMappings[r.song.id] || []
  }))
}
