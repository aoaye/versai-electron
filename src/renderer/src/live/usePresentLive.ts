import { useCallback, useMemo } from 'react'
import { usePresentationStore } from '../stores/presentationStore'
import {
  applyAgendaItemLive,
  applyAgendaMediaLive,
  applyDoubleClickSlideLive,
  applyGeneratedSlidesLive,
  applyMediaBackgroundOnly,
  applyMediaHotTake
} from './goLiveSequences'

export function usePresentLive(): {
  presentPreview: () => void
  presentClickedSlide: typeof applyDoubleClickSlideLive
  presentAgendaItem: typeof applyAgendaItemLive
  presentGeneratedSlides: typeof applyGeneratedSlidesLive
  presentMediaHotTake: typeof applyMediaHotTake
  presentMediaBackgroundOnly: typeof applyMediaBackgroundOnly
  presentAgendaMedia: typeof applyAgendaMediaLive
} {
  const presentPreview = useCallback(() => {
    usePresentationStore.getState().goLive()
  }, [])

  return useMemo(
    () => ({
      presentPreview,
      presentClickedSlide: applyDoubleClickSlideLive,
      presentAgendaItem: applyAgendaItemLive,
      presentGeneratedSlides: applyGeneratedSlidesLive,
      presentMediaHotTake: applyMediaHotTake,
      presentMediaBackgroundOnly: applyMediaBackgroundOnly,
      presentAgendaMedia: applyAgendaMediaLive
    }),
    [presentPreview]
  )
}
