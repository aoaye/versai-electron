import { usePresentationStore } from '../stores/presentationStore'
import { useServiceFlowStore } from '../stores/serviceFlowStore'
import { useMediaStore } from '../stores/mediaStore'
import { syncLiveOutputText } from './liveOutputSync'
import { recordLiveTransition } from './serviceEventInstrumentation'
import type { ProjectSlide } from '../../../shared/types'

/**
 * App.tsx handleDoubleClickSlide (755–761): live = full preview deck at the
 * clicked id, not presentationStore.goLive()'s preview activeSlideId.
 */
export function applyDoubleClickSlideLive(
  slides: ProjectSlide[],
  slideId: string,
  activeServiceId: string
): void {
  const targetSlide = slides.find((s) => s.id === slideId)
  if (!targetSlide) return

  const previousLiveId = useServiceFlowStore.getState().liveId
  usePresentationStore.getState().setLiveSlides(slides)
  usePresentationStore.getState().setLiveSlideId(slideId)
  usePresentationStore.getState().lockPreviewToSlide(slideId)
  syncLiveOutputText(targetSlide.text)
  if (activeServiceId) {
    useServiceFlowStore.getState().setLiveId(activeServiceId)
  } else {
    useServiceFlowStore.getState().setLiveId('')
  }
  useMediaStore.getState().goLiveBackgroundMedia()
  usePresentationStore.getState().recordLiveTake()
  recordLiveTransition({
    action: 'take',
    previousLiveId,
    source: usePresentationStore.getState().liveTakenFrom?.takenFrom,
    nextLiveId: activeServiceId || '',
    nextSlides: slides,
    nextSlideId: slideId
  })
}

/**
 * App.tsx handleDoubleClickItem live writes (811–826 / 852–865). Preview/tab
 * side effects stay in the caller.
 */
export function applyAgendaItemLive(
  itemSlides: ProjectSlide[],
  itemId: string,
  hasPreviewBackground: boolean
): void {
  const previousLiveId = useServiceFlowStore.getState().liveId
  const firstSlide = itemSlides[0]
  usePresentationStore.getState().setLiveSlides(itemSlides)
  useServiceFlowStore.getState().setLiveId(itemId)
  if (firstSlide) {
    usePresentationStore.getState().setLiveSlideId(firstSlide.id)
    usePresentationStore.getState().lockPreviewToSlide(firstSlide.id)
    syncLiveOutputText(firstSlide.text)
  } else {
    usePresentationStore.getState().setLiveSlideId('')
    syncLiveOutputText('')
  }
  if (hasPreviewBackground) {
    useMediaStore.getState().goLiveBackgroundMedia()
  } else if (useMediaStore.getState().liveBackgroundMedia) {
    useMediaStore.getState().setLiveBackgroundMedia('')
  }
  usePresentationStore.getState().recordLiveTake()
  recordLiveTransition({
    action: 'take',
    previousLiveId,
    source: usePresentationStore.getState().liveTakenFrom?.takenFrom,
    nextLiveId: itemId,
    nextSlides: itemSlides,
    nextSlideId: firstSlide?.id ?? ''
  })
}

/**
 * ScriptureLibraryBrowser 240–248 and MediaBrowser deck present 857–865.
 */
export function applyGeneratedSlidesLive(slides: ProjectSlide[]): void {
  if (slides.length === 0) return
  const previousLiveId = useServiceFlowStore.getState().liveId
  usePresentationStore.getState().setLiveSlides(slides)
  usePresentationStore.getState().setLiveSlideId(slides[0].id)
  usePresentationStore.getState().lockPreviewToSlide(slides[0].id)
  syncLiveOutputText(slides[0].text)

  const activeServiceId = useServiceFlowStore.getState().activeId
  if (activeServiceId) {
    useServiceFlowStore.getState().setLiveId(activeServiceId)
  } else {
    useServiceFlowStore.getState().setLiveId('')
  }
  useMediaStore.getState().goLiveBackgroundMedia()
  usePresentationStore.getState().recordLiveTake()
  recordLiveTransition({
    action: 'take',
    previousLiveId,
    source: usePresentationStore.getState().liveTakenFrom?.takenFrom,
    nextLiveId: activeServiceId || '',
    nextSlides: slides,
    nextSlideId: slides[0].id
  })
}

/**
 * App.tsx handleDoubleClickMedia (1162–1173): promote preview background.
 * Caller still sets library tab / preview chrome.
 */
export function applyMediaHotTake(filePath: string): void {
  const previousLiveId = useServiceFlowStore.getState().liveId
  usePresentationStore.getState().setLiveSlides([])
  usePresentationStore.getState().setLiveSlideId('')
  syncLiveOutputText('')
  useServiceFlowStore.getState().setLiveId('')
  useMediaStore.getState().setPreviewBackgroundMedia(filePath)
  useMediaStore.getState().goLiveBackgroundMedia()
  usePresentationStore.getState().recordLiveTake()
  recordLiveTransition({
    action: 'hot-take',
    previousLiveId,
    source: usePresentationStore.getState().liveTakenFrom?.takenFrom,
    nextLiveId: '',
    nextSlides: [],
    nextSlideId: ''
  })
}

/**
 * MediaBrowser 901–903: set live background only — does not promote preview.
 */
export function applyMediaBackgroundOnly(filePath: string): void {
  useMediaStore.getState().setLiveBackgroundMedia(filePath)
}

/**
 * App.tsx handleDoubleClickItem media branch: set preview, promote, mark the
 * agenda item live, and clear stale foreground live slides.
 */
export function applyAgendaMediaLive(filePath: string, itemId: string): void {
  const previousLiveId = useServiceFlowStore.getState().liveId
  usePresentationStore.getState().setLiveSlides([])
  usePresentationStore.getState().setLiveSlideId('')
  syncLiveOutputText('')
  useMediaStore.getState().setPreviewBackgroundMedia(filePath)
  useMediaStore.getState().goLiveBackgroundMedia()
  useServiceFlowStore.getState().setLiveId(itemId)
  usePresentationStore.getState().recordLiveTake()
  recordLiveTransition({
    action: 'hot-take',
    previousLiveId,
    source: usePresentationStore.getState().liveTakenFrom?.takenFrom,
    nextLiveId: itemId,
    nextSlides: [],
    nextSlideId: ''
  })
}
