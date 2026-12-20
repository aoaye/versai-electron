import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import * as schema from './schema'
import { getCanonicalDataDirectory } from './seedCanonicalScripture'

type Db = BetterSQLite3Database<typeof schema>

interface BookAliasSeedRow {
  id: string
  bookId: string
  languageTag: string
  alias: string
  normalisedAlias: string
  aliasKind: schema.BookAliasKind
}

interface BookAliasSeedFile {
  provenance: string
  aliases: BookAliasSeedRow[]
}

export function getBookAliasSeedProvenance(): string {
  const filePath = path.join(getCanonicalDataDirectory(), 'book-aliases-en.json')
  const data = JSON.parse(readFileSync(filePath, 'utf-8')) as BookAliasSeedFile
  return data.provenance
}

export function seedBookAliases(db: Db): void {
  const existing = new Set(
    db
      .select({ id: schema.bookAliases.id })
      .from(schema.bookAliases)
      .all()
      .map((row) => row.id)
  )

  const filePath = path.join(getCanonicalDataDirectory(), 'book-aliases-en.json')
  const data = JSON.parse(readFileSync(filePath, 'utf-8')) as BookAliasSeedFile

  db.transaction((tx) => {
    for (const row of data.aliases) {
      if (existing.has(row.id)) continue
      tx.insert(schema.bookAliases)
        .values({
          id: row.id,
          bookId: row.bookId,
          languageTag: row.languageTag,
          alias: row.alias,
          normalisedAlias: row.normalisedAlias,
          aliasKind: row.aliasKind
        })
        .run()
    }
  })
}
