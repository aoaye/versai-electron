import { eq } from 'drizzle-orm'
import { getDb } from '../db'
import { settings } from '../schema'

export async function getSetting(key: string): Promise<string | null> {
  const db = getDb()
  const entry = await db.select().from(settings).where(eq(settings.key, key)).get()
  return entry ? entry.value : null
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = getDb()
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value }
    })
    .run()
}
