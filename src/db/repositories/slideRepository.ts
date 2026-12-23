import type { SlideInfo, SlideUpdate } from '../../shared/types'
import { and, eq, sql } from 'drizzle-orm'
import { getDb } from '../db'
import { slides } from '../schema'
import { buildClonedSlideInfo } from './slideClone'

export { buildClonedSlideInfo } from './slideClone'

export type { SlideInfo }

export async function getAllSlides(): Promise<SlideInfo[]> {
  const db = getDb()
  return db.select().from(slides).all()
}

export async function getSlideById(id: string): Promise<SlideInfo | null> {
  const db = getDb()
  const slide = await db.select().from(slides).where(eq(slides.id, id)).get()
  return slide || null
}

export async function createSlide(slideData: SlideInfo): Promise<void> {
  const db = getDb()
  await db
    .insert(slides)
    .values({
      ...slideData,
      category: slideData.category || 'General'
    })
    .run()
}

export async function updateSlide(
  id: string,
  { expectedUpdatedAtMs, ...changes }: SlideUpdate
): Promise<SlideInfo | null> {
  // SQLite stores seconds. Advance even on rapid saves or a backward clock step.
  return (
    getDb()
      .update(slides)
      .set({
        ...changes,
        updatedAt: sql`max(${slides.updatedAt}+1, unixepoch())`
      })
      .where(and(eq(slides.id, id), eq(slides.updatedAt, new Date(expectedUpdatedAtMs))))
      .returning()
      .get() ?? null
  )
}

export async function deleteSlide(id: string): Promise<void> {
  const db = getDb()
  await db.delete(slides).where(eq(slides.id, id)).run()
}

export async function cloneSlide(id: string): Promise<SlideInfo | null> {
  const source = await getSlideById(id)
  if (!source) return null
  const cloned = buildClonedSlideInfo(source)
  await createSlide(cloned)
  return cloned
}
