import { usePresentationStore } from '../stores/presentationStore'
import { useOutputStore } from '../stores/outputStore'
import { useServiceFlowStore } from '../stores/serviceFlowStore'
import { useMediaStore } from '../stores/mediaStore'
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

  usePresentationStore.getState().setLiveSlides(slides)
  usePresentationStore.getState().setLiveSlideId(slideId)
  useOutputStore.getState().setLiveOutputText(targetSlide.text)
  if (activeServiceId) {
    useServiceFlowStore.getState().setLiveId(activeServiceId)
  }
  useMediaStore.getState().goLiveBackgroundMedia()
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
  const firstSlide = itemSlides[0]
  usePresentationStore.getState().setLiveSlides(itemSlides)
  useServiceFlowStore.getState().setLiveId(itemId)
  if (firstSlide) {
    usePresentationStore.getState().setLiveSlideId(firstSlide.id)
    useOutputStore.getState().setLiveOutputText(firstSlide.text)
  } else {
    usePresentationStore.getState().setLiveSlideId('')
    useOutputStore.getState().setLiveOutputText('')
  }
  if (hasPreviewBackground) {
    useMediaStore.getState().goLiveBackgroundMedia()
  }
}

/**
 * ScriptureLibraryBrowser 240–248 and MediaBrowser deck present 857–865.
 */
export function applyGeneratedSlidesLive(slides: ProjectSlide[]): void {
  usePresentationStore.getState().setLiveSlides(slides)
  usePresentationStore.getState().setLiveSlideId(slides[0].id)
  useOutputStore.getState().setLiveOutputText(slides[0].text)

  const activeServiceId = useServiceFlowStore.getState().activeId
  if (activeServiceId) {
    useServiceFlowStore.getState().setLiveId(activeServiceId)
  }
  useMediaStore.getState().goLiveBackgroundMedia()
}

/**
 * App.tsx handleDoubleClickMedia (1162–1173): promote preview background.
 * Caller still sets library tab / preview chrome.
 */
export function applyMediaHotTake(filePath: string): void {
  useMediaStore.getState().setPreviewBackgroundMedia(filePath)
  useMediaStore.getState().goLiveBackgroundMedia()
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
  useMediaStore.getState().setPreviewBackgroundMedia(filePath)
  useMediaStore.getState().goLiveBackgroundMedia()
  useServiceFlowStore.getState().setLiveId(itemId)
}
