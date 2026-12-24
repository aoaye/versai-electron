import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { exportSnapshot, restoreSnapshot, type RestoreContext } from '../../../src/db/backup'
import type { AppSettings } from '../../../src/shared/types'

let temp: string
let backup: string
let db: Database.Database
let context: RestoreContext
let prefs: AppSettings
const migrationsFolder = path.join(__dirname, '../../../src/db/migrations')
const title = (): unknown => db.prepare('SELECT title FROM songs').pluck().get()

beforeEach(async () => {
  temp = await mkdtemp(path.join(tmpdir(), 'versai-snapshot-test-'))
  backup = path.join(temp, 'example.versai')
  const databasePath = path.join(temp, 'database.db')
  prefs = { language: 'en', theme: 'system', autoUpdate: false }
  context = {
    databasePath,
    migrationsFolder,
    confirm: jest.fn().mockResolvedValue(true),
    getSettings: () => prefs,
    applySettings: (next) => {
      prefs = next
    },
    close: jest.fn(() => {
      if (db.open) db.close()
    }),
    open: () => {
      db = new Database(databasePath)
    }
  }
  context.open()
  migrate(drizzle(db), { migrationsFolder })
  db.pragma('journal_mode = WAL')
  db.pragma('wal_autocheckpoint = 0')
  db.exec("INSERT INTO songs(id,title,created_at,updated_at) VALUES ('s','Snapshot',1,1)")
  await exportSnapshot(db, prefs, backup)
  db.exec("UPDATE songs SET title='Current'")
  prefs = { ...prefs, theme: 'dark' }
})
afterEach(async () => {
  if (db.open) db.close()
  await rm(temp, { recursive: true, force: true })
})
it('includes committed WAL content and confirms the selected file before replacement', async () => {
  expect(await restoreSnapshot(backup, context)).toBe(true)
  expect(context.confirm).toHaveBeenCalledWith(expect.objectContaining({ file: backup, songs: 1 }))
  expect(title()).toBe('Snapshot')
  expect(prefs.theme).toBe('system')
})
it('keeps the active database open if the operator cancels after validation', async () => {
  context.confirm = jest.fn().mockResolvedValue(false)
  expect(await restoreSnapshot(backup, context)).toBe(false)
  expect(context.close).not.toHaveBeenCalled()
  expect(title()).toBe('Current')
})
it('rejects a corrupt database even with a SQLite header before showing confirmation', async () => {
  const payload = JSON.parse(await readFile(backup, 'utf8'))
  payload.database = Buffer.from('SQLite format 3\0broken').toString('base64')
  await writeFile(backup, JSON.stringify(payload))
  await expect(restoreSnapshot(backup, context)).rejects.toMatchObject({
    message: expect.any(String)
  })
  expect(context.close).not.toHaveBeenCalled()
  expect(context.confirm).not.toHaveBeenCalled()
  expect(title()).toBe('Current')
})
it('restores previous settings and original data on failure after opening the new file', async () => {
  context.applySettings = (next) => {
    prefs = next
    if (next.theme === 'system') throw new Error('Settings failed')
  }
  await expect(restoreSnapshot(backup, context)).rejects.toThrow('Settings failed')
  expect(title()).toBe('Current')
  expect(prefs.theme).toBe('dark')
})

it('rejects unusable settings without closing the current library', async () => {
  const payload = JSON.parse(await readFile(backup, 'utf8'))
  payload.settings = { autoUpdate: 'yes' }
  await writeFile(backup, JSON.stringify(payload))
  await expect(restoreSnapshot(backup, context)).rejects.toThrow('Invalid or unsupported')
  expect(context.close).not.toHaveBeenCalled()
  expect(context.confirm).not.toHaveBeenCalled()
  expect(title()).toBe('Current')
})
it('recovers the original database when opening the candidate fails', async () => {
  const originalOpen = context.open
  context.open = jest
    .fn()
    .mockImplementationOnce(() => {
      throw new Error('Failed to reopen')
    })
    .mockImplementation(originalOpen)
  await expect(restoreSnapshot(backup, context)).rejects.toThrow('Failed to reopen')
  expect(title()).toBe('Current')
  expect(prefs.theme).toBe('dark')
})

it.each([
  'CREATE VIEW unexpected_view AS SELECT id FROM songs',
  'DROP TRIGGER kg_prune; CREATE TRIGGER kg_prune AFTER DELETE ON kg_edges BEGIN SELECT 1; END',
  'DROP TRIGGER kg_prune'
])('refuses unexpected or missing archive schema objects before confirmation (%s)', async (sql) => {
  db.exec(sql)
  await exportSnapshot(db, prefs, backup)
  await expect(restoreSnapshot(backup, context)).rejects.toThrow('Unexpected database objects')
  expect(context.confirm).not.toHaveBeenCalled()
  expect(context.close).not.toHaveBeenCalled()
})
