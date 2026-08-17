import { readFileSync } from 'node:fs'
import path from 'node:path'
import { count } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import * as schema from './schema'
import { getCanonicalDataDirectory } from './seedCanonicalScripture'

type Db = BetterSQLite3Database<typeof schema>

interface VerseAlignmentSeedRow {
  id: string
  translationId: string | null
  kind: schema.VerseAlignmentKind
  localBookNumber?: number | null
  localChapter?: number | null
  localVerseStart?: number | null
  localVerseEnd?: number | null
  canonicalVerseIdStart?: string | null
  canonicalVerseIdEnd?: string | null
  offsetBookId?: string | null
  offsetChapterStart?: number | null
  offsetChapterEnd?: number | null
  offsetDelta?: number | null
  provenance: string
}

interface VerseAlignmentSeedFile {
  provenance: string
  alignments: VerseAlignmentSeedRow[]
}

export function getVerseAlignmentSeedProvenance(): string {
  const filePath = path.join(getCanonicalDataDirectory(), 'verse-alignments.json')
  const data = JSON.parse(readFileSync(filePath, 'utf-8')) as VerseAlignmentSeedFile
  return data.provenance
}

export function seedVerseAlignments(db: Db): void {
  const existing = db.select({ count: count() }).from(schema.verseAlignments).get()?.count ?? 0
  if (existing > 0) {
    return
  }

  const filePath = path.join(getCanonicalDataDirectory(), 'verse-alignments.json')
  const data = JSON.parse(readFileSync(filePath, 'utf-8')) as VerseAlignmentSeedFile
  const now = new Date()

  db.transaction((tx) => {
    for (const row of data.alignments) {
      tx.insert(schema.verseAlignments)
        .values({
          id: row.id,
          translationId: row.translationId,
          kind: row.kind,
          localBookNumber: row.localBookNumber ?? null,
          localChapter: row.localChapter ?? null,
          localVerseStart: row.localVerseStart ?? null,
          localVerseEnd: row.localVerseEnd ?? null,
          canonicalVerseIdStart: row.canonicalVerseIdStart ?? null,
          canonicalVerseIdEnd: row.canonicalVerseIdEnd ?? null,
          offsetBookId: row.offsetBookId ?? null,
          offsetChapterStart: row.offsetChapterStart ?? null,
          offsetChapterEnd: row.offsetChapterEnd ?? null,
          offsetDelta: row.offsetDelta ?? null,
          provenance: row.provenance,
          createdAt: now
        })
        .run()
    }
  })
}
