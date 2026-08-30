import type { ProjectSlide } from '../types'

export interface SlidePageGroup {
  sourceSlideId: string
  /** Peers sharing `sourceSlideId`, sorted by `pageIndex` then `id`. */
  pages: ProjectSlide[]
  /** 0-based index of the active slide within `pages`. */
  pageIndex: number
  /** Operator-facing total; prefers stamped metadata when peers are incomplete. */
  pageCount: number
}

/**
 * Resolve the multi-page source group for the active preview slide.
 * Returns null when metadata is missing or `pageCount <= 1` (no carousel chrome).
 */
export function resolveSlidePageGroup(
  slides: readonly ProjectSlide[],
  activeSlideId: string
): SlidePageGroup | null {
  const active = slides.find((s) => s.id === activeSlideId)
  if (!active) return null

  const sourceSlideId = active.sourceSlideId
  if (!sourceSlideId) return null
  if (typeof active.pageCount !== 'number' || !Number.isFinite(active.pageCount)) return null
  if (active.pageCount <= 1) return null

  const pages = slides
    .filter((s) => s.sourceSlideId === sourceSlideId)
    .slice()
    .sort((a, b) => {
      const ai = typeof a.pageIndex === 'number' ? a.pageIndex : Number.POSITIVE_INFINITY
      const bi = typeof b.pageIndex === 'number' ? b.pageIndex : Number.POSITIVE_INFINITY
      if (ai !== bi) return ai - bi
      return a.id.localeCompare(b.id)
    })

  if (pages.length === 0) return null

  const stampedMax = pages.reduce((max, slide) => {
    if (typeof slide.pageCount === 'number' && Number.isFinite(slide.pageCount)) {
      return Math.max(max, slide.pageCount)
    }
    return max
  }, active.pageCount)

  const pageCount = Math.max(stampedMax, pages.length)
  if (pageCount <= 1) return null

  const pageIndex = pages.findIndex((p) => p.id === activeSlideId)
  if (pageIndex < 0) return null

  return { sourceSlideId, pages, pageIndex, pageCount }
}
