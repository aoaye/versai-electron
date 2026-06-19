import { app } from 'electron'
import path from 'path'
import Database from 'better-sqlite3'
import { drizzle, BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import * as schema from './schema'

let dbInstance: BetterSQLite3Database<typeof schema> | null = null
let sqliteInstance: Database.Database | null = null

export function initDatabase(): BetterSQLite3Database<typeof schema> {
  if (dbInstance) return dbInstance

  const dbPath = path.join(app.getPath('userData'), 'database.db')

  // Open the SQLite database
  sqliteInstance = new Database(dbPath)

  // Enable foreign keys
  sqliteInstance.pragma('foreign_keys = ON')

  // Initialize Drizzle ORM
  dbInstance = drizzle(sqliteInstance, { schema })

  // Run programmatic migrations
  const migrationsFolder = app.isPackaged
    ? path.join(process.resourcesPath, 'migrations')
    : path.join(__dirname, '../../src/db/migrations')

  migrate(dbInstance, { migrationsFolder })

  return dbInstance
}

export function getDb(): BetterSQLite3Database<typeof schema> {
  if (!dbInstance) {
    throw new Error('Database not initialized. Call initDatabase() first.')
  }
  return dbInstance
}

export function setDbInstance(db: BetterSQLite3Database<typeof schema>): void {
  dbInstance = db
}

export function setSqliteInstance(sqlite: Database.Database): void {
  sqliteInstance = sqlite
}

export function getSqlite(): Database.Database {
  if (!sqliteInstance) {
    throw new Error('Database not initialized. Call initDatabase() first.')
  }
  return sqliteInstance
}

export function closeDatabase(): void {
  if (sqliteInstance) {
    sqliteInstance.close()
    sqliteInstance = null
    dbInstance = null
  }
}
