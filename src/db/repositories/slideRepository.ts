import { eq } from 'drizzle-orm'
import { getDb } from '../db'
import { slides } from '../schema'
import { buildClonedSlideInfo } from './slideClone'

export { buildClonedSlideInfo } from './slideClone'

export interface SlideInfo {
  id: string
  title: string
  category?: string
  content: string | null
  isFavorite?: boolean
  createdAt: Date
  updatedAt: Date
}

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
  slideData: Partial<Omit<SlideInfo, 'id' | 'createdAt'>>
): Promise<void> {
  const db = getDb()
  await db.update(slides).set(slideData).where(eq(slides.id, id)).run()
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
