export interface ClonedSlideSource {
  id: string
  title: string
  category?: string
  content: string | null
  createdAt: Date
  updatedAt: Date
}

export function buildClonedSlideInfo(
  source: ClonedSlideSource,
  now = new Date()
): ClonedSlideSource {
  return {
    id: `slides-${now.getTime()}-${Math.random().toString(36).substr(2, 9)}`,
    title: `${source.title} (Copy)`,
    category: source.category || 'General',
    content: source.content,
    createdAt: now,
    updatedAt: now
  }
}
