import { eq } from 'drizzle-orm'
import { getDb } from '../db'
import { songs, tags, songTags } from '../schema'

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
    createdAt: Date
    updatedAt: Date
  },
  tagNames: string[] = []
): Promise<void> {
  const db = getDb()

  db.transaction((tx) => {
    tx.insert(songs).values(songData).run()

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
