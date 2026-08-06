import { eq } from 'drizzle-orm'
import { getDb } from '../db'
import { slides } from '../schema'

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
  const newId = `slides-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
  const now = new Date()
  const cloned: SlideInfo = {
    id: newId,
    title: `${source.title} (Copy)`,
    category: source.category || 'General',
    content: source.content,
    createdAt: now,
    updatedAt: now
  }
  await createSlide(cloned)
  return cloned
}
