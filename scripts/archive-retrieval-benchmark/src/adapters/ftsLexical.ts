/**
 * FTS5 lexical adapter over an in-memory better-sqlite3 database (VRS-268).
 */

import Database from 'better-sqlite3'
import { buildFtsMatchQuery } from '../../../../src/db/songFtsHelpers'
import { sqliteDatabaseOptions } from '../../../../src/db/sqliteNativeBinding'
import type { ArchiveSyntheticCorpus } from '../corpus'
import {
  estimateRssBytes,
  percentile,
  scoreMrr,
  scoreRecallAt1,
  type ArchiveAdapterRunResult,
  type ArchiveRetrievalAdapter,
  type ArchiveSearchHit
} from './types'

function createFtsDb(corpus: ArchiveSyntheticCorpus): Database.Database {
  const db = new Database(':memory:', sqliteDatabaseOptions())
  db.exec(`
    CREATE TABLE docs (
      id TEXT PRIMARY KEY,
      service_run_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      text TEXT NOT NULL,
      tags TEXT NOT NULL
    );
    CREATE VIRTUAL TABLE docs_fts USING fts5(
      text,
      content='docs',
      content_rowid='rowid'
    );
  `)

  const insert = db.prepare(
    `INSERT INTO docs (id, service_run_id, kind, text, tags) VALUES (?, ?, ?, ?, ?)`
  )
  const insertFts = db.prepare(`INSERT INTO docs_fts (rowid, text) VALUES (?, ?)`)

  const tx = db.transaction(() => {
    for (const doc of corpus.documents) {
      const info = insert.run(doc.id, doc.serviceRunId, doc.kind, doc.text, doc.tags.join(' '))
      insertFts.run(Number(info.lastInsertRowid), doc.text)
    }
  })
  tx()
  return db
}

function search(
  db: Database.Database,
  corpus: ArchiveSyntheticCorpus,
  queryText: string,
  filter: ArchiveSyntheticCorpus['queries'][number]['filter'],
  limit: number
): ArchiveSearchHit[] {
  const match = buildFtsMatchQuery(queryText)
  if (!match) return []

  const clauses: string[] = ['docs_fts MATCH ?']
  const params: unknown[] = [match]

  if (filter?.kind) {
    clauses.push('docs.kind = ?')
    params.push(filter.kind)
  }
  if (filter?.serviceRunId) {
    clauses.push('docs.service_run_id = ?')
    params.push(filter.serviceRunId)
  }
  if (filter?.tag) {
    clauses.push('docs.tags LIKE ?')
    params.push(`%${filter.tag}%`)
  }

  const sql = `
    SELECT docs.id AS id, bm25(docs_fts) AS score
    FROM docs_fts
    JOIN docs ON docs.rowid = docs_fts.rowid
    WHERE ${clauses.join(' AND ')}
    ORDER BY score
    LIMIT ?
  `
  params.push(limit)

  const rows = db.prepare(sql).all(...params) as Array<{ id: string; score: number }>
  // bm25: lower is better — invert for higher-is-better scores
  return rows.map((row) => ({
    documentId: row.id,
    score: -row.score
  }))
}

export const ftsLexicalAdapter: ArchiveRetrievalAdapter = {
  profileId: 'fts_lexical',
  async run(corpus) {
    const buildStarted = performance.now()
    const db = createFtsDb(corpus)
    const indexBuildMs = performance.now() - buildStarted

    const latencies: number[] = []
    let recallSum = 0
    let mrrSum = 0

    for (const query of corpus.queries) {
      const t0 = performance.now()
      const hits = search(db, corpus, query.text, query.filter, 10)
      latencies.push(performance.now() - t0)
      recallSum += scoreRecallAt1(query.relevantIds, hits)
      mrrSum += scoreMrr(query.relevantIds, hits)
    }

    // Lifecycle: update one doc, delete one, rebuild FTS
    const updateStarted = performance.now()
    const victim = corpus.documents[0]
    if (victim) {
      db.prepare(`UPDATE docs SET text = ? WHERE id = ?`).run(`${victim.text} updated`, victim.id)
      db.prepare(`INSERT INTO docs_fts(docs_fts) VALUES('rebuild')`).run()
    }
    const updateMs = performance.now() - updateStarted

    const deleteStarted = performance.now()
    if (victim) {
      db.prepare(`DELETE FROM docs WHERE id = ?`).run(victim.id)
      db.prepare(`INSERT INTO docs_fts(docs_fts) VALUES('rebuild')`).run()
    }
    const deleteMs = performance.now() - deleteStarted

    const rebuildStarted = performance.now()
    db.prepare(`INSERT INTO docs_fts(docs_fts) VALUES('rebuild')`).run()
    const rebuildMs = performance.now() - rebuildStarted

    const diskBytes = corpus.documents.reduce((sum, d) => sum + d.text.length * 2, 0)
    latencies.sort((a, b) => a - b)

    const result: ArchiveAdapterRunResult = {
      profileId: 'fts_lexical',
      status: 'ok',
      corpusSize: corpus.sizeClass,
      lifecycle: {
        indexBuildMs,
        updateMs,
        deleteMs,
        rebuildMs,
        rssBytes: estimateRssBytes(corpus.documents.length, 256),
        diskBytes,
        rowCount: corpus.documents.length
      },
      search: {
        recallAt1: corpus.queries.length === 0 ? 0 : recallSum / corpus.queries.length,
        mrr: corpus.queries.length === 0 ? 0 : mrrSum / corpus.queries.length,
        queryLatencyMsP95: percentile(latencies, 95)
      }
    }

    db.close()
    return result
  }
}
