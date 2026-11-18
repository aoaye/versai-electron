import { getSqlite } from './db'
import {
  buildFtsMatchQuery,
  clampSongSearchLimit,
  SONG_SEARCH_DEFAULT_LIMIT
} from './songFtsHelpers'

export {
  buildFtsMatchQuery,
  clampSongSearchLimit,
  SONG_SEARCH_DEFAULT_LIMIT,
  SONG_SEARCH_MIN_LIMIT,
  SONG_SEARCH_MAX_LIMIT,
  sanitizeFtsToken
} from './songFtsHelpers'

const CREATE_FTS_SQL = `
CREATE VIRTUAL TABLE IF NOT EXISTS songs_fts USING fts5(
  id UNINDEXED,
  title,
  artist,
  lyrics,
  tags,
  tokenize = 'porter unicode61'
);
`

function normalizeTagsText(tags?: string | readonly string[] | null): string {
  if (!tags) return ''
  if (typeof tags === 'string') return tags
  return tags.join(' ')
}

let verifiedSqlite: unknown = null

function songsFtsHasTagsColumn(): boolean {
  const sqlite = getSqlite()
  if (verifiedSqlite === sqlite) return true
  const cols = sqlite.prepare('PRAGMA table_info(songs_fts)').all() as Array<{ name: string }>
  const hasTags = cols.some((c) => c.name === 'tags')
  if (hasTags) verifiedSqlite = sqlite
  return hasTags
}

export function ensureSongsFtsTable(): boolean {
  const sqlite = getSqlite()
  const existingCols = sqlite.prepare('PRAGMA table_info(songs_fts)').all() as Array<{
    name: string
  }>
  let migrated = false
  if (existingCols.length > 0 && !existingCols.some((c) => c.name === 'tags')) {
    sqlite.exec('DROP TABLE IF EXISTS songs_fts')
    verifiedSqlite = null
    migrated = true
  }
  sqlite.exec(CREATE_FTS_SQL)
  if (songsFtsHasTagsColumn()) {
    verifiedSqlite = sqlite
  }
  return migrated
}

export function deleteSongFromFts(songId: string): void {
  ensureSongsFtsTable()
  const sqlite = getSqlite()
  sqlite.prepare('DELETE FROM songs_fts WHERE id = ?').run(songId)
}

export function upsertSongFts(song: {
  id: string
  title: string
  artist?: string | null
  lyrics?: string | null
  tags?: string | readonly string[] | null
}): void {
  if (!songsFtsHasTagsColumn()) {
    ensureSongsFtsReady()
  }
  const sqlite = getSqlite()
  const tagsText = normalizeTagsText(song.tags)
  const tx = sqlite.transaction(() => {
    sqlite.prepare('DELETE FROM songs_fts WHERE id = ?').run(song.id)
    sqlite
      .prepare('INSERT INTO songs_fts (id, title, artist, lyrics, tags) VALUES (?, ?, ?, ?, ?)')
      .run(song.id, song.title || '', song.artist || '', song.lyrics || '', tagsText)
  })
  tx()
}

/** Full rebuild of the FTS index from the songs table (background-safe). */
export function rebuildSongsFts(): { indexed: number } {
  const sqlite = getSqlite()
  ensureSongsFtsTable()

  const rows = sqlite
    .prepare(
      `SELECT s.id AS id,
              s.title AS title,
              s.artist AS artist,
              s.lyrics AS lyrics,
              COALESCE(GROUP_CONCAT(t.name, ' '), '') AS tags
       FROM songs s
       LEFT JOIN song_tags st ON st.song_id = s.id
       LEFT JOIN tags t ON t.id = st.tag_id
       GROUP BY s.id`
    )
    .all() as Array<{
    id: string
    title: string
    artist: string | null
    lyrics: string | null
    tags: string | null
  }>

  const insert = sqlite.prepare(
    'INSERT INTO songs_fts (id, title, artist, lyrics, tags) VALUES (?, ?, ?, ?, ?)'
  )

  const rebuild = sqlite.transaction(() => {
    sqlite.exec('DELETE FROM songs_fts')
    for (const row of rows) {
      insert.run(row.id, row.title || '', row.artist || '', row.lyrics || '', row.tags || '')
    }
  })
  rebuild()

  return { indexed: rows.length }
}

/**
 * Ensure FTS exists and is roughly in sync with songs (e.g. after migrate/seed).
 */
export function ensureSongsFtsReady(): void {
  const sqlite = getSqlite()
  const migrated = ensureSongsFtsTable()
  if (migrated || !songsFtsHasTagsColumn()) {
    rebuildSongsFts()
    return
  }

  const ftsCount = (
    sqlite.prepare('SELECT COUNT(*) AS c FROM songs_fts').get() as { c: number } | undefined
  )?.c
  const songCount = (
    sqlite.prepare('SELECT COUNT(*) AS c FROM songs').get() as { c: number } | undefined
  )?.c

  if ((ftsCount ?? 0) !== (songCount ?? 0)) {
    rebuildSongsFts()
  }
}

/** Return ordered song IDs matching the FTS query (no lyrics payload). */
export function searchSongIdsViaFts(query: string, limit?: number): string[] {
  const match = buildFtsMatchQuery(query)
  if (!match) return []

  if (!songsFtsHasTagsColumn()) {
    ensureSongsFtsReady()
  }

  const capped = clampSongSearchLimit(limit ?? SONG_SEARCH_DEFAULT_LIMIT)
  const sqlite = getSqlite()

  try {
    const rows = sqlite
      .prepare(
        `SELECT songs_fts.id AS id
         FROM songs_fts
         WHERE songs_fts MATCH ?
         ORDER BY rank
         LIMIT ?`
      )
      .all(match, capped) as Array<{ id: string }>
    return rows.map((r) => r.id)
  } catch (err) {
    console.warn('songs_fts MATCH failed, falling back to empty:', err)
    return []
  }
}
