import { eq, desc, sql, count, inArray } from 'drizzle-orm'
import { getDb } from '../db'
import { songs, tags, songTags, recentItems, songVersions } from '../schema'
import { logItemUsage } from './usageRepository'
import {
  deleteSongFromFts,
  searchSongIdsViaFts,
  upsertSongFts,
  clampSongSearchLimit
} from '../songFts'
import { buildPersistedStructureFromLyrics } from '../../shared/songModel/buildFromLyrics'
import { insertPersistedSongStructure } from '../migrateSongsCanonical'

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
  latestVersionId: string | null
  isFavorite: boolean
  createdAt: Date
  updatedAt: Date
  tags: SongTagInfo[]
}

/** List projection: lyrics/verseArrangement omitted (null) to keep library payloads light. */
const songListColumns = {
  id: songs.id,
  title: songs.title,
  artist: songs.artist,
  composer: songs.composer,
  lyrics: sql<string | null>`NULL`.as('lyrics'),
  verseArrangement: sql<string | null>`NULL`.as('verse_arrangement'),
  latestVersionId: songs.latestVersionId,
  isFavorite: songs.isFavorite,
  createdAt: songs.createdAt,
  updatedAt: songs.updatedAt
}

/**
 * Fetch all songs without lyrics/arrangement payloads, including tags.
 */
export async function getAllSongs(): Promise<SongWithTags[]> {
  const db = getDb()
  const allSongs = await db.select(songListColumns).from(songs).all()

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

  const mappingsBySongId = allMappings.reduce<Record<string, SongTagInfo[]>>((acc, mapping) => {
    if (!acc[mapping.songId]) {
      acc[mapping.songId] = []
    }
    acc[mapping.songId].push(mapping.tag)
    return acc
  }, {})

  return allSongs.map((song) => ({
    ...song,
    lyrics: null,
    verseArrangement: null,
    latestVersionId: song.latestVersionId ?? null,
    tags: mappingsBySongId[song.id] || []
  }))
}

/**
 * Fetch a single song with full lyrics + tags (for open/edit/preview).
 * When versionId is provided and differs from tip, lyrics are projected from that version.
 */
export async function getSongById(
  id: string,
  options: { versionId?: string | null } = {}
): Promise<SongWithTags | null> {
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

  let lyrics = song.lyrics
  let verseArrangement = song.verseArrangement
  const requestedVersionId = options.versionId
  if (requestedVersionId && song.latestVersionId && requestedVersionId !== song.latestVersionId) {
    const versionRow = await db
      .select()
      .from(songVersions)
      .where(eq(songVersions.id, requestedVersionId))
      .get()
    if (versionRow && versionRow.songId === id) {
      lyrics = versionRow.projectedLyrics
      verseArrangement = versionRow.projectedVerseArrangement
    }
  }

  return {
    ...song,
    lyrics,
    verseArrangement,
    latestVersionId: song.latestVersionId ?? null,
    tags: associatedTags
  }
}

/**
 * FTS5 search over title/artist/lyrics. Returns list projection (no lyrics) capped 100–200.
 */
export async function searchSongs(query: string, limit?: number): Promise<SongWithTags[]> {
  const ids = searchSongIdsViaFts(query, clampSongSearchLimit(limit))
  if (ids.length === 0) return []

  const db = getDb()
  const rows = await db.select(songListColumns).from(songs).where(inArray(songs.id, ids)).all()

  const byId = new Map(
    rows.map((song) => [
      song.id,
      {
        ...song,
        lyrics: null,
        verseArrangement: null,
        latestVersionId: song.latestVersionId ?? null,
        tags: [] as SongTagInfo[]
      }
    ])
  )

  const tagMappings = await getTagsForSongs(ids)
  const ordered: SongWithTags[] = []
  for (const id of ids) {
    const song = byId.get(id)
    if (!song) continue
    ordered.push({ ...song, tags: tagMappings[id] || [] })
  }
  return ordered
}

/**
 * Create a new song, automatically generating or linking tags.
 */
function insertNewSong(
  tx: Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0],
  songData: Parameters<typeof createSong>[0]
): void {
  tx.insert(songs)
    .values({
      ...songData,
      latestVersionId: null,
      isFavorite: songData.isFavorite ?? false
    })
    .run()

  const structure = buildPersistedStructureFromLyrics({
    songId: songData.id,
    lyrics: songData.lyrics,
    verseArrangement: songData.verseArrangement
  })
  insertPersistedSongStructure(tx, structure, {
    dualWriteLyrics: songData.lyrics ?? null,
    dualWriteArrangement: songData.verseArrangement ?? null
  })
}

export function importServiceSongs(entries: { title: string; lyrics: string }[]): void {
  getDb().transaction((tx) => {
    for (const entry of entries) {
      const songData = {
        ...entry,
        id: crypto.randomUUID(),
        createdAt: new Date(),
        updatedAt: new Date()
      }
      insertNewSong(tx, songData)
      upsertSongFts(songData)
    }
  })
}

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
    insertNewSong(tx, songData)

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

  try {
    upsertSongFts({
      id: songData.id,
      title: songData.title,
      artist: songData.artist,
      lyrics: songData.lyrics,
      tags: tagNames
    })
  } catch (err) {
    console.warn('Failed to upsert song FTS row:', err)
  }
}

function getSongTagNamesSync(songId: string): string[] {
  const db = getDb()
  const rows = db
    .select({ name: tags.name })
    .from(songTags)
    .innerJoin(tags, eq(songTags.tagId, tags.id))
    .where(eq(songTags.songId, songId))
    .all()
  return rows.map((r) => r.name)
}

/**
 * Update song data and associated tags.
 * Content fields (lyrics / verseArrangement) create a new immutable version + dual-write tip.
 * Metadata-only fields do not create a version.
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
  const contentTouched =
    Object.prototype.hasOwnProperty.call(songData, 'lyrics') ||
    Object.prototype.hasOwnProperty.call(songData, 'verseArrangement')

  db.transaction((tx) => {
    const metadataPatch: Partial<{
      title: string
      artist: string | null
      composer: string | null
      isFavorite: boolean
      updatedAt: Date
      lyrics: string | null
      verseArrangement: string | null
    }> = {}

    if (songData.title !== undefined) metadataPatch.title = songData.title
    if (songData.artist !== undefined) metadataPatch.artist = songData.artist
    if (songData.composer !== undefined) metadataPatch.composer = songData.composer
    if (songData.isFavorite !== undefined) metadataPatch.isFavorite = songData.isFavorite
    if (songData.updatedAt !== undefined) metadataPatch.updatedAt = songData.updatedAt

    if (contentTouched) {
      const current = tx.select().from(songs).where(eq(songs.id, id)).get()
      if (!current) return
      const nextLyrics = songData.lyrics !== undefined ? songData.lyrics : current.lyrics
      const nextArrangement =
        songData.verseArrangement !== undefined
          ? songData.verseArrangement
          : current.verseArrangement
      const structure = buildPersistedStructureFromLyrics({
        songId: id,
        lyrics: nextLyrics,
        verseArrangement: nextArrangement
      })
      insertPersistedSongStructure(tx, structure, {
        dualWriteLyrics: nextLyrics,
        dualWriteArrangement: nextArrangement,
        updateSongTimestamps: true
      })
      if (songData.updatedAt !== undefined) {
        tx.update(songs).set({ updatedAt: songData.updatedAt }).where(eq(songs.id, id)).run()
      }
      // Apply remaining metadata in same txn after version insert.
      const metaOnly: Partial<{
        title: string
        artist: string | null
        composer: string | null
        isFavorite: boolean
      }> = {}
      if (metadataPatch.title !== undefined) metaOnly.title = metadataPatch.title
      if (metadataPatch.artist !== undefined) metaOnly.artist = metadataPatch.artist
      if (metadataPatch.composer !== undefined) metaOnly.composer = metadataPatch.composer
      if (metadataPatch.isFavorite !== undefined) metaOnly.isFavorite = metadataPatch.isFavorite
      if (Object.keys(metaOnly).length > 0) {
        tx.update(songs).set(metaOnly).where(eq(songs.id, id)).run()
      }
    } else if (Object.keys(metadataPatch).length > 0) {
      tx.update(songs).set(metadataPatch).where(eq(songs.id, id)).run()
    }

    if (tagNames !== undefined) {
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

  try {
    const full = await db.select().from(songs).where(eq(songs.id, id)).get()
    if (full) {
      upsertSongFts({
        id: full.id,
        title: full.title,
        artist: full.artist,
        lyrics: full.lyrics,
        tags: tagNames ?? getSongTagNamesSync(id)
      })
    }
  } catch (err) {
    console.warn('Failed to upsert song FTS row after update:', err)
  }
}

export async function listSongVersions(
  songId: string
): Promise<Array<{ id: string; createdAt: Date; label: string | null }>> {
  const db = getDb()
  return db
    .select({
      id: songVersions.id,
      createdAt: songVersions.createdAt,
      label: songVersions.label
    })
    .from(songVersions)
    .where(eq(songVersions.songId, songId))
    .orderBy(desc(songVersions.createdAt))
    .all()
}

/**
 * Delete a song from the database.
 */
export async function deleteSong(id: string): Promise<void> {
  const db = getDb()
  await db.delete(songs).where(eq(songs.id, id)).run()
  try {
    deleteSongFromFts(id)
  } catch (err) {
    console.warn('Failed to delete song FTS row:', err)
  }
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
  await logItemUsage('song', songId)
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
    .where(inArray(songTags.songId, songIds))
    .all()

  return allMappings.reduce<Record<string, SongTagInfo[]>>((acc, mapping) => {
    if (!acc[mapping.songId]) {
      acc[mapping.songId] = []
    }
    acc[mapping.songId].push(mapping.tag)
    return acc
  }, {})
}

/**
 * Get recently used songs (list projection — no lyrics).
 */
export async function getRecentSongs(limit = 10): Promise<SongWithTags[]> {
  const db = getDb()

  const recentRows = await db
    .select({
      id: songs.id,
      title: songs.title,
      artist: songs.artist,
      composer: songs.composer,
      latestVersionId: songs.latestVersionId,
      isFavorite: songs.isFavorite,
      createdAt: songs.createdAt,
      updatedAt: songs.updatedAt,
      latestOpened: sql<number>`MAX(${recentItems.openedAt})`
    })
    .from(recentItems)
    .innerJoin(songs, eq(recentItems.itemId, songs.id))
    .where(eq(recentItems.itemType, 'song'))
    .groupBy(songs.id)
    .orderBy(desc(sql`MAX(${recentItems.openedAt})`))
    .limit(limit)
    .all()

  const songIds = recentRows.map((r) => r.id)
  const tagMappings = await getTagsForSongs(songIds)

  return recentRows.map((r) => ({
    id: r.id,
    title: r.title,
    artist: r.artist,
    composer: r.composer,
    lyrics: null,
    verseArrangement: null,
    latestVersionId: r.latestVersionId ?? null,
    isFavorite: r.isFavorite,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    tags: tagMappings[r.id] || []
  }))
}

/**
 * Get most frequently used songs (list projection — no lyrics).
 */
export async function getMostUsedSongs(limit = 10): Promise<SongWithTags[]> {
  const db = getDb()

  const mostUsedRows = await db
    .select({
      id: songs.id,
      title: songs.title,
      artist: songs.artist,
      composer: songs.composer,
      latestVersionId: songs.latestVersionId,
      isFavorite: songs.isFavorite,
      createdAt: songs.createdAt,
      updatedAt: songs.updatedAt,
      useCount: count()
    })
    .from(recentItems)
    .innerJoin(songs, eq(recentItems.itemId, songs.id))
    .where(eq(recentItems.itemType, 'song'))
    .groupBy(songs.id)
    .orderBy(desc(count()))
    .limit(limit)
    .all()

  const songIds = mostUsedRows.map((r) => r.id)
  const tagMappings = await getTagsForSongs(songIds)

  return mostUsedRows.map((r) => ({
    id: r.id,
    title: r.title,
    artist: r.artist,
    composer: r.composer,
    lyrics: null,
    verseArrangement: null,
    latestVersionId: r.latestVersionId ?? null,
    isFavorite: r.isFavorite,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    tags: tagMappings[r.id] || []
  }))
}

export interface SaveSongContentVersionInput {
  songId: string
  title: string
  artist?: string | null
  composer?: string | null
  isFavorite?: boolean
  tags?: string[]
  structure: import('../../shared/songModel/types').PersistedSongStructure
  projectedLyrics: string | null
  projectedVerseArrangement: string | null
  /** When true, create the logical song row if missing. */
  createIfMissing?: boolean
}

/**
 * Persist an immutable content version from an editor structure (VRS-173).
 * Always inserts a new song_versions row; dual-writes tip projection + latest_version_id.
 */
export async function saveContentVersion(input: SaveSongContentVersionInput): Promise<{
  songId: string
  versionId: string
}> {
  const db = getDb()
  const { newSongModelId } = await import('../../shared/songModel/ids')
  const { remapPersistedStructureIds } =
    await import('../../shared/songModel/remapPersistedStructureIds')
  const versionId = newSongModelId()
  const now = new Date()

  // Fresh ids for every nested row — PKs are global; onConflictDoNothing would drop
  // chords/lines when reusing ids from a prior tip version.
  const structure = remapPersistedStructureIds(input.structure, {
    songId: input.songId,
    versionId,
    createdAt: now
  })
  structure.version.projectedLyrics = input.projectedLyrics
  structure.version.projectedVerseArrangement = input.projectedVerseArrangement

  db.transaction((tx) => {
    const existing = tx.select().from(songs).where(eq(songs.id, input.songId)).get()
    if (!existing) {
      if (!input.createIfMissing) {
        throw new Error(`Song not found: ${input.songId}`)
      }
      tx.insert(songs)
        .values({
          id: input.songId,
          title: input.title,
          artist: input.artist ?? null,
          composer: input.composer ?? null,
          lyrics: input.projectedLyrics,
          verseArrangement: input.projectedVerseArrangement,
          latestVersionId: null,
          isFavorite: input.isFavorite ?? false,
          createdAt: now,
          updatedAt: now
        })
        .run()
    } else {
      tx.update(songs)
        .set({
          title: input.title,
          artist: input.artist ?? null,
          composer: input.composer ?? null,
          isFavorite: input.isFavorite ?? existing.isFavorite,
          updatedAt: now
        })
        .where(eq(songs.id, input.songId))
        .run()
    }

    insertPersistedSongStructure(tx, structure, {
      dualWriteLyrics: input.projectedLyrics,
      dualWriteArrangement: input.projectedVerseArrangement,
      updateSongTimestamps: true
    })

    if (input.tags !== undefined) {
      tx.delete(songTags).where(eq(songTags.songId, input.songId)).run()
      for (const tagName of input.tags) {
        let tag = tx.select().from(tags).where(eq(tags.name, tagName)).get()
        if (!tag) {
          const tagId = `tag-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`
          const newTag = { id: tagId, name: tagName, createdAt: now }
          tx.insert(tags).values(newTag).run()
          tag = newTag
        }
        tx.insert(songTags).values({ songId: input.songId, tagId: tag.id }).run()
      }
    }
  })

  try {
    upsertSongFts({
      id: input.songId,
      title: input.title,
      artist: input.artist ?? null,
      lyrics: input.projectedLyrics,
      tags: input.tags ?? getSongTagNamesSync(input.songId)
    })
  } catch (err) {
    console.warn('Failed to upsert song FTS after saveContentVersion:', err)
  }

  return { songId: input.songId, versionId }
}

export async function getSongStructure(
  songId: string,
  options: { versionId?: string | null } = {}
): Promise<import('../../shared/songModel/types').PersistedSongStructure | null> {
  const db = getDb()
  const song = await db.select().from(songs).where(eq(songs.id, songId)).get()
  if (!song) return null
  const versionId = options.versionId ?? song.latestVersionId
  if (!versionId) {
    const { buildPersistedStructureFromLyrics } =
      await import('../../shared/songModel/buildFromLyrics')
    return buildPersistedStructureFromLyrics({
      songId,
      lyrics: song.lyrics,
      verseArrangement: song.verseArrangement
    })
  }
  const { loadPersistedSongStructure } = await import('./songVersionRepository')
  return loadPersistedSongStructure(versionId)
}
