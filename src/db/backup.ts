import { linkSync, readFileSync, copyFileSync, existsSync, renameSync, rmSync } from 'node:fs'
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { z } from 'zod'
import type { AppSettings } from '../shared/types'

const payloadSchema = z.object({
  version: z.literal(1),
  database: z.string().min(1),
  exportedAt: z.number().int().positive(),
  settings: z
    .object({
      theme: z.enum(['light', 'dark', 'system']),
      language: z.string().min(1),
      autoUpdate: z.boolean()
    })
    .passthrough()
})

export async function exportSnapshot(
  db: Database.Database,
  settings: AppSettings,
  destination: string
): Promise<void> {
  if (path.extname(destination).toLowerCase() !== '.versai')
    throw new Error('Choose a .versai backup file.')
  const temp = await mkdtemp(path.join(path.dirname(destination), '.versai-export-'))
  try {
    const snapshot = path.join(temp, 'snapshot.db')
    // SQLite's online backup API includes committed data still in a WAL.
    await db.backup(snapshot)
    const database = (await readFile(snapshot)).toString('base64')
    const payload = { version: 1, exportedAt: Date.now(), settings, database }
    const staged = path.join(temp, 'backup.versai')
    await writeFile(staged, JSON.stringify(payload), { mode: 0o600, flush: true })
    await rename(staged, destination)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}

export interface RestoreContext {
  databasePath: string
  migrationsFolder: string
  confirm: (summary: { file: string; exportedAt: number; songs: number }) => Promise<boolean>
  close: () => void
  open: () => void
  getSettings: () => AppSettings
  applySettings: (settings: AppSettings) => void
}

// Only accept executable schema objects reconstructed from the bundled
// migrations. Names alone cannot establish that an invalidation trigger is safe.
function verifyArchiveTriggers(
  db: Database.Database,
  migrationsFolder: string,
  beforeMigration: boolean
): void {
  const objects = (source: Database.Database): unknown[] =>
    source
      .prepare(
        "SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE type IN ('trigger','view') ORDER BY type,name"
      )
      .raw()
      .all()
  const actual = objects(db)
  if (beforeMigration && !actual.length) return
  const expected = new Database(':memory:')
  try {
    migrate(drizzle(expected), { migrationsFolder })
    if (JSON.stringify(actual) !== JSON.stringify(objects(expected)))
      throw new Error('Unexpected database objects in backup.')
  } finally {
    expected.close()
  }
}

function validateSnapshot(candidate: string, context: RestoreContext): number {
  const db = new Database(candidate, {
    fileMustExist: true
  })
  try {
    db.pragma('trusted_schema = OFF')
    if (db.pragma('integrity_check', { simple: true }) !== 'ok')
      throw new Error('The backup database is damaged.')
    verifyArchiveTriggers(db, context.migrationsFolder, true)
    const last = db.prepare('SELECT max(created_at) FROM __drizzle_migrations').pluck().get()
    if (typeof last !== 'number') throw new Error('Missing VersAI migration history.')
    const history = JSON.parse(
      readFileSync(path.join(context.migrationsFolder, 'meta', '_journal.json'), 'utf8')
    ) as { entries: { when: number }[] }
    if (!history.entries.some((entry) => entry.when === last))
      throw new Error('Unsupported database version. Check for a newer VersAI release.')
    db.pragma('journal_mode = DELETE')
    db.pragma('foreign_keys = ON')
    migrate(drizzle(db), { migrationsFolder: context.migrationsFolder })
    verifyArchiveTriggers(db, context.migrationsFolder, false)
    db.prepare('SELECT id,title,lyrics,latest_version_id FROM songs LIMIT 0').all()
    db.prepare('SELECT key,value FROM settings LIMIT 0').all()
    db.prepare('SELECT id,file_path,media_type FROM media LIMIT 0').all()
    db.prepare('SELECT id,title,content FROM slides LIMIT 0').all()
    db.prepare('SELECT id,translation_id,text FROM bible_verses LIMIT 0').all()
    if (db.prepare('PRAGMA foreign_key_check').get())
      throw new Error('The backup contains broken database references.')
    return Number(db.prepare('SELECT count(*) FROM songs').pluck().get())
  } finally {
    db.close()
  }
}

const sidecars = ['-wal', '-shm', '-journal']
export async function restoreSnapshot(file: string, context: RestoreContext): Promise<boolean> {
  const raw = await readFile(file, 'utf8')
  let decoded: unknown
  try {
    decoded = JSON.parse(raw)
  } catch {
    throw new Error('Choose a valid .versai backup file.')
  }
  const parsed = payloadSchema.safeParse(decoded)
  if (!parsed.success) throw new Error('Invalid or unsupported VersAI backup.')
  const { database, settings, exportedAt } = parsed.data
  const bytes = Buffer.from(database, 'base64')
  if (
    bytes.toString('ascii', 0, 16) !== 'SQLite format 3\0' ||
    bytes.toString('base64') !== database
  )
    throw new Error('Invalid backup database.')
  const target = context.databasePath
  const temp = await mkdtemp(path.join(path.dirname(target), '.versai-restore-'))
  const candidate = path.join(temp, 'candidate.db')
  const previous = path.join(temp, 'original.db')
  let keepRecovery = false
  try {
    await writeFile(candidate, bytes, { mode: 0o600, flush: true })
    const songs = validateSnapshot(candidate, context)
    if (!(await context.confirm({ file, exportedAt, songs }))) return false
    const oldSettings = context.getSettings()
    // Never yield the main event loop while the published database is closed.
    context.close()
    let switched = false
    let settingsChanged = false
    try {
      if (sidecars.some((suffix) => existsSync(target + suffix)))
        throw new Error('Database still in use. Close other instances and try again.')
      // Keep the old inode for recovery without blocking on another full copy.
      // Filesystems without hard links can still restore using a regular copy.
      try {
        linkSync(target, previous)
      } catch {
        copyFileSync(target, previous)
      }
      renameSync(candidate, target)
      switched = true
      context.open()
      settingsChanged = true
      context.applySettings(settings)
    } catch (error) {
      try {
        if (switched) {
          context.close()
          for (const suffix of sidecars) rmSync(target + suffix, { force: true })
          renameSync(previous, target)
        }
        context.open()
        if (settingsChanged) context.applySettings(oldSettings)
      } catch (rollback) {
        keepRecovery = true
        throw new Error(
          `Could not reopen the previous database. Recovery folder: ${temp}. ${String(rollback)}`
        )
      }
      throw error
    }
    return true
  } finally {
    if (!keepRecovery)
      await rm(temp, { recursive: true, force: true }).catch((error) =>
        console.warn('Could not remove temporary restore files', error)
      )
  }
}
