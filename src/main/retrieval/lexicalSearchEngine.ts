import { buildFtsMatchQuery, clampScriptureSearchLimit } from '../../db/scriptureFts'
import { getSqlite } from '../../db/db'

export type LexicalHitSource = 'verse' | 'chunk'

export interface LexicalSearchHit {
  canonicalVerseId: string
  translationId: string
  source: LexicalHitSource
  chunkId: string | null
  rank: number
}

export interface LexicalSearchEngine {
  search(query: string, translationIds: readonly string[], limit?: number): LexicalSearchHit[]
}

/**
 * FTS5 lexical retrieval over verse and chunk search_text (VRS-129).
 * Ranking uses SQLite FTS5 `rank`; MATCH queries reuse `buildFtsMatchQuery`.
 */
export class FtsLexicalSearchEngine implements LexicalSearchEngine {
  search(query: string, translationIds: readonly string[], limit?: number): LexicalSearchHit[] {
    const match = buildFtsMatchQuery(query)
    if (!match || translationIds.length === 0) {
      return []
    }

    const uniqueIds = [...new Set(translationIds.filter((id) => id.trim().length > 0))]
    if (uniqueIds.length === 0) {
      return []
    }

    const capped = clampScriptureSearchLimit(limit)
    const placeholders = uniqueIds.map(() => '?').join(', ')
    const sqlite = getSqlite()

    try {
      const rows = sqlite
        .prepare(
          `SELECT canonical_verse_id AS canonicalVerseId,
                  translation_id AS translationId,
                  source,
                  chunk_id AS chunkId,
                  rank
           FROM scripture_fts
           WHERE scripture_fts MATCH ?
             AND translation_id IN (${placeholders})
             AND canonical_verse_id IS NOT NULL
             AND canonical_verse_id != ''
           ORDER BY rank
           LIMIT ?`
        )
        .all(match, ...uniqueIds, capped) as Array<{
        canonicalVerseId: string
        translationId: string
        source: LexicalHitSource
        chunkId: string | null
        rank: number
      }>

      return rows.map((row) => ({
        canonicalVerseId: row.canonicalVerseId,
        translationId: row.translationId,
        source: row.source,
        chunkId: row.chunkId,
        rank: row.rank
      }))
    } catch (err) {
      console.warn('scripture_fts MATCH failed, falling back to empty:', err)
      return []
    }
  }
}

let engine: LexicalSearchEngine | null = null

export function getLexicalSearchEngine(): LexicalSearchEngine {
  if (!engine) {
    engine = new FtsLexicalSearchEngine()
  }
  return engine
}

/** Test-only reset. */
export function resetLexicalSearchEngineForTests(): void {
  engine = null
}
