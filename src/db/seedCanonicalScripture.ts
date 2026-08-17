import { readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { count } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import manifest from './data/manifest.json'
import * as schema from './schema'

type Db = BetterSQLite3Database<typeof schema>

const INSERT_CHUNK_SIZE = 500

export function getCanonicalDataDirectory(): string {
  try {
    if (app.isPackaged) {
      return path.join(process.resourcesPath, 'db-data')
    }
  } catch {
    // electron unavailable in unit tests
  }

  const fromCompiledMain = path.join(__dirname, '../../src/db/data')
  if (existsSync(fromCompiledMain)) {
    return fromCompiledMain
  }

  return path.join(__dirname, 'data')
}

function loadDataFile<T>(filename: string): T {
  const filePath = path.join(getCanonicalDataDirectory(), filename)
  return JSON.parse(readFileSync(filePath, 'utf-8')) as T
}

function insertInChunks<T>(
  db: Db,
  table: Parameters<Db['insert']>[0],
  rows: T[],
  chunkSize = INSERT_CHUNK_SIZE
): void {
  for (let i = 0; i < rows.length; i += chunkSize) {
    db.insert(table)
      .values(rows.slice(i, i + chunkSize) as never[])
      .run()
  }
}

export function seedCanonicalScripture(db: Db): void {
  const existing = db.select({ count: count() }).from(schema.canons).get()?.count ?? 0
  if (existing > 0) {
    return
  }

  const canonsData = loadDataFile<Array<{ id: string; name: string }>>('canons.json')
  const booksData =
    loadDataFile<Array<{ id: string; testament: string; chapterCount: number }>>('books.json')
  const canonBooksData =
    loadDataFile<Array<{ canonId: string; bookId: string; position: number }>>('canon-books.json')
  const canonicalVersesData =
    loadDataFile<
      Array<{ id: string; bookId: string; chapter: number; verse: number; ordinal: number }>
    >('canonical-verses.json')

  db.transaction((tx) => {
    insertInChunks(tx, schema.canons, canonsData)
    insertInChunks(tx, schema.books, booksData)
    insertInChunks(tx, schema.canonBooks, canonBooksData)
    insertInChunks(tx, schema.canonicalVerses, canonicalVersesData)
  })
}

export function getCanonicalScriptureManifest(): typeof manifest {
  return manifest
}
