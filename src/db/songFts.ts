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
  tokenize = 'porter unicode61'
);
`

export function ensureSongsFtsTable(): void {
  const sqlite = getSqlite()
  sqlite.exec(CREATE_FTS_SQL)
}

export function deleteSongFromFts(songId: string): void {
  const sqlite = getSqlite()
  sqlite.prepare('DELETE FROM songs_fts WHERE id = ?').run(songId)
}

export function upsertSongFts(song: {
  id: string
  title: string
  artist?: string | null
  lyrics?: string | null
}): void {
  const sqlite = getSqlite()
  const tx = sqlite.transaction(() => {
    sqlite.prepare('DELETE FROM songs_fts WHERE id = ?').run(song.id)
    sqlite
      .prepare('INSERT INTO songs_fts (id, title, artist, lyrics) VALUES (?, ?, ?, ?)')
      .run(song.id, song.title || '', song.artist || '', song.lyrics || '')
  })
  tx()
}

/** Full rebuild of the FTS index from the songs table (background-safe). */
export function rebuildSongsFts(): { indexed: number } {
  const sqlite = getSqlite()
  ensureSongsFtsTable()

  const rows = sqlite.prepare('SELECT id, title, artist, lyrics FROM songs').all() as Array<{
    id: string
    title: string
    artist: string | null
    lyrics: string | null
  }>

  const insert = sqlite.prepare(
    'INSERT INTO songs_fts (id, title, artist, lyrics) VALUES (?, ?, ?, ?)'
  )

  const rebuild = sqlite.transaction(() => {
    sqlite.exec('DELETE FROM songs_fts')
    for (const row of rows) {
      insert.run(row.id, row.title || '', row.artist || '', row.lyrics || '')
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
  ensureSongsFtsTable()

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
