import { extractScripturePassageKey } from '../../../shared/liveSuggestions/passageHistory'
import type { ProjectSlide } from '../../../shared/types'
import { useOutputStore, type ClearedLiveSnapshot } from '../stores/outputStore'
import { usePresentationStore } from '../stores/presentationStore'
import { useScriptureHistoryStore } from '../stores/scriptureHistoryStore'
import { useServiceFlowStore } from '../stores/serviceFlowStore'
import { recordOutputModeChange } from './serviceEventInstrumentation'

const MAX_LABEL_LENGTH = 32

function truncateLabel(text: string): string {
  const firstLine =
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean) ?? ''
  if (!firstLine) return 'live slide'
  return firstLine.length > MAX_LABEL_LENGTH
    ? `${firstLine.slice(0, MAX_LABEL_LENGTH - 1)}…`
    : firstLine
}

export function buildClearedLiveLabel(
  slide: ProjectSlide | undefined,
  liveOutputText: string
): string {
  if (slide) {
    const primaryRef = slide.scripture?.primary.reference?.trim()
    if (primaryRef) return primaryRef
    const scripture = extractScripturePassageKey(slide)
    if (scripture?.referenceLabel) return scripture.referenceLabel
    if (slide.text?.trim()) return truncateLabel(slide.text)
  }
  if (liveOutputText.trim()) return truncateLabel(liveOutputText)
  return 'live slide'
}

export function hasLiveTextToClear(args: {
  liveSlides: readonly ProjectSlide[]
  liveSlideId: string
  liveOutputText: string
}): boolean {
  return Boolean(
    args.liveSlideId || args.liveSlides.length > 0 || args.liveOutputText.trim().length > 0
  )
}

/**
 * One-shot Clear action: wipes live slide/text content, detaches scripture
 * follow-along, keeps background media / timers / public overlays running,
 * and stores a single transient snapshot for 1-click recovery without
 * disturbing Preview.
 */
export function clearLiveText(): boolean {
  const presentation = usePresentationStore.getState()
  const output = useOutputStore.getState()
  const serviceFlow = useServiceFlowStore.getState()

  const canClear = hasLiveTextToClear({
    liveSlides: presentation.liveSlides,
    liveSlideId: presentation.liveSlideId,
    liveOutputText: output.liveOutputText
  })
  if (!canClear) return false

  const activeSlide = presentation.liveSlides.find((s) => s.id === presentation.liveSlideId)
  const snapshot: ClearedLiveSnapshot = {
    liveSlides: presentation.liveSlides,
    liveSlideId: presentation.liveSlideId,
    lyricStep: presentation.lyricStep,
    liveOutputText: output.liveOutputText,
    liveTakenFrom: presentation.liveTakenFrom,
    liveId: serviceFlow.liveId,
    label: buildClearedLiveLabel(activeSlide, output.liveOutputText),
    clearedAtMs: Date.now()
  }

  // Cancel any pending auto-advance timer and clear live slide/text state.
  // Clearing liveSlides/liveSlideId automatically detaches scripture follow-along.
  if (presentation.autoAdvanceTimeoutId) {
    clearTimeout(presentation.autoAdvanceTimeoutId)
  }
  usePresentationStore.setState({
    liveSlides: [],
    liveSlideId: '',
    lyricStep: 0,
    autoAdvanceTimeoutId: null
  })
  useScriptureHistoryStore.getState().setPreStagedNextRef(null)

  // Preserve outputMode 'blackout'/'logo' if active; otherwise ensure 'live' (isClear: false)
  // so background media, public overlays, and countdown timers remain visible.
  const previousMode = output.outputMode
  const nextMode = previousMode === 'clear' ? 'live' : previousMode
  useOutputStore.setState({
    outputMode: nextMode,
    isBlackout: nextMode === 'blackout',
    isLogoOnly: nextMode === 'logo',
    isClear: false,
    liveOutputText: '',
    lastClearedLive: snapshot
  })

  recordOutputModeChange({
    action: 'clear',
    mode: nextMode,
    previousMode
  })
  return true
}

/**
 * Restores the last cleared live slide/text snapshot in one click without
 * altering Preview (`transientPreviewSlides`, `activeSlideId`, `previewSource`).
 */
export function restoreLastClearedLive(): boolean {
  const output = useOutputStore.getState()
  const snapshot = output.lastClearedLive
  if (!snapshot) return false

  usePresentationStore.setState({
    liveSlides: snapshot.liveSlides,
    liveSlideId: snapshot.liveSlideId,
    lyricStep: snapshot.lyricStep,
    liveTakenFrom: snapshot.liveTakenFrom
  })
  if (snapshot.liveId) {
    useServiceFlowStore.getState().setLiveId(snapshot.liveId)
  } else {
    useServiceFlowStore.getState().setLiveId('')
  }
  usePresentationStore.getState().setupAutoAdvance()

  const previousMode = output.outputMode
  const nextMode = previousMode === 'clear' ? 'live' : previousMode
  useOutputStore.setState({
    outputMode: nextMode,
    isBlackout: nextMode === 'blackout',
    isLogoOnly: nextMode === 'logo',
    isClear: false,
    liveOutputText: snapshot.liveOutputText,
    lastClearedLive: null
  })

  if (previousMode !== nextMode) {
    recordOutputModeChange({
      action: 'output-mode',
      mode: nextMode,
      previousMode
    })
  }
  return true
}
