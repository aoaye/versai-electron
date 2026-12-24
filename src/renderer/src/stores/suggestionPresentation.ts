import type { HydratedSuggestion } from '../../../shared/liveSuggestions/types'
import type { PresentationMode } from '../../../shared/types'

export function canTakeSuggestionLive(
  card: HydratedSuggestion,
  mode: PresentationMode,
  frozen: boolean
): boolean {
  return !card.chapterOnly && mode === 'direct-live' && !frozen
}
