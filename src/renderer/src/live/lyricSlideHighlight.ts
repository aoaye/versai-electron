import type { LyricTrackingSessionSnapshot } from '../../../shared/lyricTracking/coordinator'
import type { ProjectSlide } from '../../../shared/types'
import { resolvePaginatedSlideId } from '../utils/scriptureSlidesWithDisplayFit'
import { buildLyricFollowViewModel } from './lyricFollowViewModel'

export type LyricSlideHighlight = 'tracked' | 'suggested' | 'none'
export interface LyricGridBinding {
  itemId: string
  serviceRunId: string
}
export interface LyricHighlights {
  trackedId?: string
  suggestedId?: string
}

export function resolveLyricDeckSlideId(id: string, slides: ProjectSlide[]): string {
  return slides.some((s) => s.id === id) ? id : resolvePaginatedSlideId(id, slides)
}

export function lyricGridHighlights(
  session: LyricTrackingSessionSnapshot,
  binding: LyricGridBinding,
  slides: ProjectSlide[],
  enabled: boolean
): LyricHighlights {
  if (
    !enabled ||
    session.serviceRunId !== binding.serviceRunId ||
    session.itemId !== binding.itemId
  )
    return {}
  const view = buildLyricFollowViewModel(session, { suggestionsOnlyEnabled: enabled })
  if (
    !view.visible ||
    !view.showCurrentHighlight ||
    !view.current ||
    session.tracker?.slideId !== view.current.slideId
  )
    return {}
  const trackedId = resolveLyricDeckSlideId(view.current.slideId, slides)
  if (!slides.some((s) => s.id === trackedId)) return {}
  const early = view.alternatives.find((s) => s.kind === 'early')
  const suggestedId = early && resolveLyricDeckSlideId(early.slideId, slides)
  return { trackedId, suggestedId: suggestedId === trackedId ? undefined : suggestedId }
}

export function getLyricSlideHighlight(
  state: LyricHighlights,
  slideId: string
): LyricSlideHighlight {
  if (state.trackedId === slideId) return 'tracked'
  return state.suggestedId === slideId ? 'suggested' : 'none'
}
