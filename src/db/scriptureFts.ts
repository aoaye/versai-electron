import { getSqlite } from './db'
import { buildFtsMatchQuery } from './songFtsHelpers'

export { buildFtsMatchQuery }

const CREATE_FTS_SQL = `
CREATE VIRTUAL TABLE IF NOT EXISTS scripture_fts USING fts5(
  row_id UNINDEXED,
  source UNINDEXED,
  translation_id UNINDEXED,
  canonical_verse_id UNINDEXED,
  chunk_id UNINDEXED,
  search_text,
  tokenize = 'porter unicode61'
);
`

const INSERT_SQL = `INSERT INTO scripture_fts (
  row_id, source, translation_id, canonical_verse_id, chunk_id, search_text
) VALUES (?, ?, ?, ?, ?, ?)`

export function ensureScriptureFtsTable(): void {
  getSqlite().exec(CREATE_FTS_SQL)
}

export function deleteScriptureFtsByTranslation(translationId: string): void {
  const sqlite = getSqlite()
  ensureScriptureFtsTable()
  sqlite.prepare('DELETE FROM scripture_fts WHERE translation_id = ?').run(translationId)
}

export function deleteScriptureFtsChunksForPivot(pivotId: string): void {
  const sqlite = getSqlite()
  ensureScriptureFtsTable()
  sqlite
    .prepare(`DELETE FROM scripture_fts WHERE translation_id = ? AND source = 'chunk'`)
    .run(pivotId)
}

export function rebuildVerseFtsForTranslation(translationId: string): { indexed: number } {
  const sqlite = getSqlite()
  ensureScriptureFtsTable()
  const rows = sqlite
    .prepare(
      `SELECT id, translation_id, canonical_verse_id, search_text
       FROM bible_verses
       WHERE translation_id = ?
         AND search_text IS NOT NULL
         AND search_text != ''
         AND canonical_verse_id IS NOT NULL`
    )
    .all(translationId) as Array<{
    id: string
    translation_id: string
    canonical_verse_id: string
    search_text: string
  }>

  const insert = sqlite.prepare(INSERT_SQL)
  const rebuild = sqlite.transaction(() => {
    sqlite
      .prepare(`DELETE FROM scripture_fts WHERE translation_id = ? AND source = 'verse'`)
      .run(translationId)
    for (const row of rows) {
      insert.run(
        `verse:${row.id}`,
        'verse',
        row.translation_id,
        row.canonical_verse_id,
        null,
        row.search_text
      )
    }
  })
  rebuild()
  return { indexed: rows.length }
}

export function rebuildChunkFtsForPivot(pivotId: string): { indexed: number } {
  const sqlite = getSqlite()
  ensureScriptureFtsTable()
  const rows = sqlite
    .prepare(
      `SELECT chunks.id AS chunk_id,
              chunks.pivot_id AS translation_id,
              chunks.start_verse_id AS canonical_verse_id,
              canonical_texts.search_text AS search_text
       FROM chunks
       INNER JOIN canonical_texts ON canonical_texts.id = chunks.canonical_text_id
       WHERE chunks.pivot_id = ?
         AND canonical_texts.search_text IS NOT NULL
         AND canonical_texts.search_text != ''`
    )
    .all(pivotId) as Array<{
    chunk_id: string
    translation_id: string
    canonical_verse_id: string
    search_text: string
  }>

  const insert = sqlite.prepare(INSERT_SQL)
  const rebuild = sqlite.transaction(() => {
    sqlite
      .prepare(`DELETE FROM scripture_fts WHERE translation_id = ? AND source = 'chunk'`)
      .run(pivotId)
    for (const row of rows) {
      insert.run(
        `chunk:${row.chunk_id}`,
        'chunk',
        row.translation_id,
        row.canonical_verse_id,
        row.chunk_id,
        row.search_text
      )
    }
  })
  rebuild()
  return { indexed: rows.length }
}

export function rebuildScriptureFts(): { indexed: number } {
  const sqlite = getSqlite()
  ensureScriptureFtsTable()
  const translations = sqlite.prepare('SELECT id FROM bible_translations').all() as Array<{
    id: string
  }>
  let indexed = 0
  sqlite.exec('DELETE FROM scripture_fts')
  for (const { id } of translations) {
    indexed += rebuildVerseFtsForTranslation(id).indexed
    indexed += rebuildChunkFtsForPivot(id).indexed
  }
  return { indexed }
}

/**
 * Ensure the table exists and is roughly in sync with verses + chunks that have search_text.
 */
export function ensureScriptureFtsReady(): void {
  const sqlite = getSqlite()
  ensureScriptureFtsTable()

  const ftsCount = (
    sqlite.prepare('SELECT COUNT(*) AS c FROM scripture_fts').get() as { c: number } | undefined
  )?.c

  const verseCount = (
    sqlite
      .prepare(
        `SELECT COUNT(*) AS c FROM bible_verses
         WHERE search_text IS NOT NULL AND search_text != '' AND canonical_verse_id IS NOT NULL`
      )
      .get() as { c: number } | undefined
  )?.c

  const chunkCount = (
    sqlite
      .prepare(
        `SELECT COUNT(*) AS c
         FROM chunks
         INNER JOIN canonical_texts ON canonical_texts.id = chunks.canonical_text_id
         WHERE canonical_texts.search_text IS NOT NULL AND canonical_texts.search_text != ''`
      )
      .get() as { c: number } | undefined
  )?.c

  const expected = (verseCount ?? 0) + (chunkCount ?? 0)
  if ((ftsCount ?? 0) !== expected) {
    rebuildScriptureFts()
  }
}

export const SCRIPTURE_SEARCH_DEFAULT_LIMIT = 50
export const SCRIPTURE_SEARCH_MAX_LIMIT = 200

export function clampScriptureSearchLimit(limit?: number): number {
  if (limit == null || Number.isNaN(Number(limit))) {
    return SCRIPTURE_SEARCH_DEFAULT_LIMIT
  }
  const n = Math.floor(Number(limit))
  return Math.min(SCRIPTURE_SEARCH_MAX_LIMIT, Math.max(1, n))
}
