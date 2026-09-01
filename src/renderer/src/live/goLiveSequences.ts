import { usePresentationStore } from '../stores/presentationStore'
import { useServiceFlowStore } from '../stores/serviceFlowStore'
import { useMediaStore } from '../stores/mediaStore'
import { useServiceEventStore } from '../stores/serviceEventStore'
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
    syncLiveOutputText(firstSlide.text)
  } else {
    usePresentationStore.getState().setLiveSlideId('')
    syncLiveOutputText('')
  }
  if (hasPreviewBackground) {
    useMediaStore.getState().goLiveBackgroundMedia()
  }
  usePresentationStore.getState().recordLiveTake()
  recordLiveTransition({
    action: 'take',
    previousLiveId,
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
  useMediaStore.getState().setPreviewBackgroundMedia(filePath)
  useMediaStore.getState().goLiveBackgroundMedia()
  const serviceEvents = useServiceEventStore.getState()
  if (serviceEvents.openRun?.status === 'ACTIVE') {
    serviceEvents.appendBatch([
      {
        eventType: 'OPERATOR_ACTION',
        source: 'OPERATOR',
        payload: { payloadVersion: 1, action: 'hot-take', detail: filePath }
      }
    ])
  }
}

/**
 * MediaBrowser 901–903: set live background only — does not promote preview.
 */
export function applyMediaBackgroundOnly(filePath: string): void {
  useMediaStore.getState().setLiveBackgroundMedia(filePath)
}

/**
 * App.tsx handleDoubleClickItem media branch: set preview, promote, mark the
 * agenda item live. Does not clear live slides.
 */
export function applyAgendaMediaLive(filePath: string, itemId: string): void {
  const previousLiveId = useServiceFlowStore.getState().liveId
  useMediaStore.getState().setPreviewBackgroundMedia(filePath)
  useMediaStore.getState().goLiveBackgroundMedia()
  useServiceFlowStore.getState().setLiveId(itemId)
  recordLiveTransition({
    action: 'hot-take',
    previousLiveId,
    nextLiveId: itemId,
    nextSlides: usePresentationStore.getState().liveSlides,
    nextSlideId: usePresentationStore.getState().liveSlideId
  })
}
