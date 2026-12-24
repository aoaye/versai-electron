import { mediaPathsMatch } from '../../../shared/mediaPath'
import { resolveContentTypeForCue } from '../../../shared/displayTemplates'
import {
  useMediaStore,
  useOutputStore,
  usePresentationStore,
  useServiceFlowStore,
  type FrozenOutputSnapshot
} from '../stores'
import { getStageChordContextCache } from './stageChordContextCache'

/**
 * Capture a snapshot of the current on-air slide, text, background, and stage context.
 */
export function captureFrozenOutputSnapshot(): FrozenOutputSnapshot {
  const { liveOutputText } = useOutputStore.getState()
  const { liveBackgroundMedia, previewBackgroundMedia } = useMediaStore.getState()
  const { liveSlideId, liveSlides, liveTakenFrom } = usePresentationStore.getState()
  const { liveId, items, liveItem: captured } = useServiceFlowStore.getState()
  const liveItem =
    captured?.id === liveId
      ? captured
      : liveId
        ? items.find((item) => item.id === liveId)
        : undefined
  const liveSlide = liveSlides.find((slide) => slide.id === liveSlideId) ?? liveSlides[0]
  const chordCtx = getStageChordContextCache()

  return {
    liveTakenFrom,
    liveSlides,
    liveSlideId,
    liveOutputText,
    liveBackgroundMedia,
    previewMediaAtFreeze: previewBackgroundMedia,
    liveId,
    liveItem,
    liveContentType: resolveContentTypeForCue({
      itemType: liveItem?.type,
      slide: liveSlide
    }),
    itemNotes: liveItem?.notes ?? null,
    slideNotes: liveSlide?.notes ?? null,
    lyricTracking: chordCtx.lyricTracking,
    songStructure: chordCtx.songStructure,
    suggestedSlideId: chordCtx.suggestedSlideId,
    itemDisplayKey: chordCtx.itemDisplayKey
  }
}

/**
 * True when the operator has navigated Preview to a different agenda item or slide
 * than the one currently held in `frozenSnapshot`.
 */
export function hasNavigatedAwayFromFrozen(params?: {
  frozenSnapshot?: FrozenOutputSnapshot | null
  activeServiceId?: string | null
  activeSlideId?: string
}): boolean {
  const frozenSnapshot = params?.frozenSnapshot ?? useOutputStore.getState().frozenSnapshot
  if (!frozenSnapshot) return false
  const activeServiceId =
    params?.activeServiceId !== undefined
      ? (params.activeServiceId ?? '')
      : (useServiceFlowStore.getState().activeId ?? '')
  const activeSlideId =
    params?.activeSlideId !== undefined
      ? params.activeSlideId
      : usePresentationStore.getState().activeSlideId
  if (activeServiceId !== frozenSnapshot.liveId || activeSlideId !== frozenSnapshot.liveSlideId)
    return true
  const preview = useMediaStore.getState().previewBackgroundMedia
  // Browsing another clip does not necessarily change the agenda or slide.
  return (
    frozenSnapshot.previewMediaAtFreeze !== undefined &&
    frozenSnapshot.previewMediaAtFreeze !== preview &&
    !mediaPathsMatch(preview, frozenSnapshot.liveBackgroundMedia)
  )
}

export interface ToggleFreezeResult {
  ok: boolean
  isFrozen: boolean
  reason?: 'clear_active' | 'nothing_live'
}

/**
 * Toggle output Freeze ON (capturing the current on-air snapshot) or OFF.
 * When unfreezing:
 * - If still on the frozen slide/item, pushes any edits made in the workspace live.
 * - If navigated elsewhere, safely returns to the original on-air item without flashing browsed items.
 */
export function toggleOutputFreeze(): ToggleFreezeResult {
  const output = useOutputStore.getState()
  if (output.isFrozen) {
    if (output.frozenSnapshot?.publicLayersOnly) {
      // A blank program must remain blank even if a preview is selected.
      output.setFrozen(false, null)
    } else if (hasNavigatedAwayFromFrozen()) {
      unfreezeReturnToOnAir()
    } else {
      unfreezeAndGoLive()
    }
    return { ok: true, isFrozen: false }
  }

  if (output.isClear) {
    return { ok: false, isFrozen: false, reason: 'clear_active' }
  }

  const { liveSlideId, liveSlides } = usePresentationStore.getState()
  const { liveBackgroundMedia } = useMediaStore.getState()
  const hasLiveContent =
    Boolean(liveSlideId) ||
    liveSlides.length > 0 ||
    Boolean(output.liveOutputText) ||
    Boolean(liveBackgroundMedia)

  if (!hasLiveContent && !output.publicLayersActive) {
    return { ok: false, isFrozen: false, reason: 'nothing_live' }
  }

  const snapshot = captureFrozenOutputSnapshot()
  if (!hasLiveContent) snapshot.publicLayersOnly = true
  output.setFrozen(true, snapshot)
  return { ok: true, isFrozen: true }
}

/**
 * Unfreeze and immediately push the operator's current Preview/edited slide live.
 */
export function unfreezeAndGoLive(): void {
  useOutputStore.getState().setFrozen(false, null)
  usePresentationStore.getState().goLive()
}

/**
 * Unfreeze and restore the workspace selection & live state back to the original on-air snapshot
 * so browsed slides/items are never flashed to Audience/Stage/Stream.
 */
export function unfreezeReturnToOnAir(): void {
  const snapshot = useOutputStore.getState().frozenSnapshot
  useOutputStore.getState().setFrozen(false, null)
  if (!snapshot) return

  const flowStore = useServiceFlowStore.getState()
  flowStore.setLiveId(snapshot.liveId, snapshot.liveItem)
  flowStore.setActiveId(snapshot.liveId)

  usePresentationStore.setState({
    loop: snapshot.liveTakenFrom?.loop ?? usePresentationStore.getState().loop,
    liveTakenFrom: snapshot.liveTakenFrom ?? null,
    previewSource: snapshot.liveTakenFrom?.takenFrom ?? null,
    liveSlides: snapshot.liveSlides,
    liveSlideId: snapshot.liveSlideId,
    activeSlideId: snapshot.liveSlideId,
    transientPreviewSlides: snapshot.liveId ? [] : snapshot.liveSlides,
    previewLockedToLive: true
  })

  if (!useOutputStore.getState().isClear) {
    useOutputStore.getState().setLiveOutputText(snapshot.liveOutputText)
  }
  useMediaStore.setState({ liveBackgroundMedia: snapshot.liveBackgroundMedia })
  if (
    snapshot.previewMediaAtFreeze !== undefined &&
    snapshot.previewMediaAtFreeze !== useMediaStore.getState().previewBackgroundMedia
  ) {
    useMediaStore.getState().setPreviewBackgroundMedia(snapshot.liveBackgroundMedia)
  }
  usePresentationStore.getState().setupAutoAdvance()
}
