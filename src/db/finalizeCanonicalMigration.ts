import type Database from 'better-sqlite3'
import { getSqlite } from './db'
import {
  listUnresolvedVerseMapExceptions,
  reconcileVerseMapExceptions,
  toCanonical
} from './repositories/alignmentRepository'

export type CanonicalCleanupBlocker =
  | {
      kind: 'pending_backfill'
      translationId: string
      bibleVerseId: string
      bookNumber: number
      chapter: number
      verse: number
    }
  | {
      kind: 'unmapped_verse'
      translationId: string
      bibleVerseId: string
      bookNumber: number
      chapter: number
      verse: number
    }
  | {
      kind: 'unresolved_exception'
      translationId: string
      bibleVerseId: string
      bookNumber: number
      chapter: number
      verse: number
      reason: string
    }

export interface CanonicalCleanupPreflight {
  ok: boolean
  blockers: CanonicalCleanupBlocker[]
}

interface NullCanonicalVerse {
  id: string
  translationId: string
  bookNumber: number
  chapter: number
  verse: number
  hasException: number
}

export function bibleVersesHasLegacyBookColumns(sqlite: Database.Database = getSqlite()): boolean {
  const columns = sqlite.pragma('table_info(bible_verses)') as Array<{ name: string }>
  const names = new Set(columns.map((column) => column.name))
  return names.has('book_name') || names.has('book_abbreviation')
}

export function runCanonicalCleanupPreflight(): CanonicalCleanupPreflight {
  const sqlite = getSqlite()
  if (!bibleVersesHasLegacyBookColumns(sqlite)) {
    return { ok: true, blockers: [] }
  }

  reconcileVerseMapExceptions()

  const blockers: CanonicalCleanupBlocker[] = []
  const nullRows = sqlite
    .prepare(
      `SELECT bv.id,
              bv.translation_id AS translationId,
              bv.book_number AS bookNumber,
              bv.chapter,
              bv.verse,
              CASE WHEN vme.id IS NULL THEN 0 ELSE 1 END AS hasException
       FROM bible_verses bv
       LEFT JOIN verse_map_exceptions vme ON vme.bible_verse_id = bv.id
       WHERE bv.canonical_verse_id IS NULL
       ORDER BY bv.translation_id, bv.book_number, bv.chapter, bv.verse`
    )
    .all() as NullCanonicalVerse[]

  for (const row of nullRows) {
    const address = {
      bookNumber: row.bookNumber,
      chapter: row.chapter,
      verse: row.verse
    }
    if (!row.hasException) {
      blockers.push({
        kind: 'pending_backfill',
        translationId: row.translationId,
        bibleVerseId: row.id,
        ...address
      })
      continue
    }
    if (!toCanonical(row.translationId, address)) {
      blockers.push({
        kind: 'unmapped_verse',
        translationId: row.translationId,
        bibleVerseId: row.id,
        ...address
      })
    }
  }

  for (const exception of listUnresolvedVerseMapExceptions()) {
    blockers.push({
      kind: 'unresolved_exception',
      translationId: exception.translationId,
      bibleVerseId: exception.bibleVerseId,
      bookNumber: exception.bookNumber,
      chapter: exception.chapter,
      verse: exception.verse,
      reason: exception.reason
    })
  }

  return { ok: blockers.length === 0, blockers }
}

function formatBlocker(blocker: CanonicalCleanupBlocker): string {
  return `${blocker.kind}: ${blocker.translationId} ${blocker.bookNumber}:${blocker.chapter}:${blocker.verse} (${blocker.bibleVerseId})`
}

export function assertCanonicalCleanupPreflight(): void {
  const result = runCanonicalCleanupPreflight()
  if (!result.ok) {
    throw new Error(
      `Canonical scripture cleanup blocked:\n${result.blockers.map(formatBlocker).join('\n')}`
    )
  }
}

export function finalizeCanonicalBibleVersesCleanup(): {
  applied: boolean
  blockers?: CanonicalCleanupBlocker[]
} {
  const sqlite = getSqlite()
  if (!bibleVersesHasLegacyBookColumns(sqlite)) {
    return { applied: false }
  }

  const preflight = runCanonicalCleanupPreflight()
  if (!preflight.ok) {
    return { applied: false, blockers: preflight.blockers }
  }

  const foreignKeysEnabled = sqlite.pragma('foreign_keys', { simple: true }) === 1
  if (foreignKeysEnabled) sqlite.pragma('foreign_keys = OFF')
  try {
    sqlite.transaction(() => {
      sqlite.exec(`
        CREATE TABLE bible_verses_new (
          id text PRIMARY KEY NOT NULL,
          translation_id text NOT NULL,
          book_number integer NOT NULL,
          chapter integer NOT NULL,
          verse integer NOT NULL,
          text text NOT NULL,
          normalized_text text,
          search_text text,
          canonical_verse_id text,
          FOREIGN KEY (translation_id) REFERENCES bible_translations(id) ON DELETE cascade,
          FOREIGN KEY (canonical_verse_id) REFERENCES canonical_verses(id)
        );
        INSERT INTO bible_verses_new (
          id, translation_id, book_number, chapter, verse, text,
          normalized_text, search_text, canonical_verse_id
        )
        SELECT
          id, translation_id, book_number, chapter, verse, text,
          normalized_text, search_text, canonical_verse_id
        FROM bible_verses;
        DROP TABLE bible_verses;
        ALTER TABLE bible_verses_new RENAME TO bible_verses;
        CREATE INDEX bible_verses_lookup_idx
          ON bible_verses (translation_id, book_number, chapter, verse);
        CREATE INDEX bible_verses_canonical_verse_id_idx
          ON bible_verses (canonical_verse_id);
      `)
    })()
  } finally {
    if (foreignKeysEnabled) sqlite.pragma('foreign_keys = ON')
  }

  const foreignKeyFailure = (sqlite.pragma('foreign_key_check') as unknown[])[0]
  if (foreignKeyFailure) {
    throw new Error(
      `Canonical scripture cleanup left an invalid foreign key: ${JSON.stringify(foreignKeyFailure)}`
    )
  }
  return { applied: true }
}
