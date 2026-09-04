/**
 * Archive chunks FTS5 helpers (VRS-269). Not modeled in Drizzle.
 */

import { getSqlite } from './db'

const CREATE_FTS_SQL = `
CREATE VIRTUAL TABLE IF NOT EXISTS archive_chunks_fts USING fts5(
  chunk_id UNINDEXED,
  generation_id UNINDEXED,
  service_run_id UNINDEXED,
  source_key UNINDEXED,
  search_text,
  tokenize = 'porter unicode61'
);
`

const INSERT_SQL = `INSERT INTO archive_chunks_fts (
  chunk_id, generation_id, service_run_id, source_key, search_text
) VALUES (?, ?, ?, ?, ?)`

export function ensureArchiveChunksFtsTable(): void {
  getSqlite().exec(CREATE_FTS_SQL)
}

export function deleteArchiveFtsForGeneration(generationId: string): void {
  const sqlite = getSqlite()
  ensureArchiveChunksFtsTable()
  sqlite.prepare('DELETE FROM archive_chunks_fts WHERE generation_id = ?').run(generationId)
}

export function deleteArchiveFtsForServiceRun(serviceRunId: string): void {
  const sqlite = getSqlite()
  ensureArchiveChunksFtsTable()
  sqlite.prepare('DELETE FROM archive_chunks_fts WHERE service_run_id = ?').run(serviceRunId)
}

export function deleteArchiveFtsForGenerationSource(
  generationId: string,
  serviceRunId: string,
  sourceKey: string
): void {
  const sqlite = getSqlite()
  ensureArchiveChunksFtsTable()
  sqlite
    .prepare(
      `DELETE FROM archive_chunks_fts
       WHERE generation_id = ? AND service_run_id = ? AND source_key = ?`
    )
    .run(generationId, serviceRunId, sourceKey)
}

export function insertArchiveFtsRows(
  rows: readonly {
    chunkId: string
    generationId: string
    serviceRunId: string
    sourceKey: string
    searchText: string
  }[]
): void {
  const sqlite = getSqlite()
  ensureArchiveChunksFtsTable()
  const insert = sqlite.prepare(INSERT_SQL)
  const tx = sqlite.transaction(() => {
    for (const row of rows) {
      if (!row.searchText.trim()) continue
      insert.run(row.chunkId, row.generationId, row.serviceRunId, row.sourceKey, row.searchText)
    }
  })
  tx()
}

export function countArchiveFtsForGeneration(generationId: string): number {
  const sqlite = getSqlite()
  ensureArchiveChunksFtsTable()
  const row = sqlite
    .prepare('SELECT COUNT(*) AS c FROM archive_chunks_fts WHERE generation_id = ?')
    .get(generationId) as { c: number } | undefined
  return row?.c ?? 0
}

export function ensureArchiveChunksFtsReady(): void {
  ensureArchiveChunksFtsTable()
}
