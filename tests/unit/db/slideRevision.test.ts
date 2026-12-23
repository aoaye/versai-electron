import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { join } from 'node:path'
import {
  createSlide,
  getSlideById,
  updateSlide
} from '../../../src/db/repositories/slideRepository'
import { toggleSlideFavorite } from '../../../src/db/repositories/usageRepository'
import { getDb } from '../../../src/db/db'

jest.mock('../../../src/db/db', () => ({ getDb: jest.fn() }))

it('advances SQLite deck revisions within a second and rejects stale or deleted rows', async () => {
  const sqlite = new Database(':memory:')
  try {
    const db = drizzle(sqlite)
    migrate(db, { migrationsFolder: join(__dirname, '../../../src/db/migrations') })
    ;(getDb as jest.Mock).mockReturnValue(db)
    const t = Date.UTC(2099, 0, 1)
    await createSlide({
      id: 'deck',
      title: 'First',
      content: '[]',
      createdAt: new Date(),
      updatedAt: new Date(t)
    })
    const edit = { expectedUpdatedAtMs: t, title: 'Second', content: '[{}]' }
    const saved = await updateSlide('deck', edit)
    expect(saved?.updatedAt.getTime()).toBe(t + 1000)
    await toggleSlideFavorite('deck')
    expect(await updateSlide('deck', edit)).toBeNull()
    const last = await updateSlide('deck', {
      ...edit,
      title: 'Third',
      expectedUpdatedAtMs: t + 1000
    })
    expect(last?.updatedAt.getTime()).toBe(t + 2000)
    expect(last?.isFavorite).toBe(true)
    expect(await getSlideById('deck')).toEqual(last)
    expect(await updateSlide('gone', edit)).toBeNull()
  } finally {
    sqlite.close()
  }
})
