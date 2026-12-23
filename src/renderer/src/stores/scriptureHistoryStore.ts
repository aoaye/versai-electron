import { create } from 'zustand'
import {
  createPassageHistoryState,
  extractScripturePassageKey,
  goBackPassageHistory,
  passageChapterId,
  peekPreviousPassage,
  pushPassageHistory,
  type PassageHistoryEntry,
  type PassageHistoryState
} from '../../../shared/liveSuggestions/passageHistory'
import { applyDoubleClickSlideLive, replaceLiveScripture } from '../live/goLiveSequences'
import { useOutputStore } from './outputStore'
import { usePresentationStore } from './presentationStore'
import { useSettingsStore } from './settingsStore'

export interface ScriptureHistoryStoreState {
  history: PassageHistoryState
  currentLiveChapterId: string | null
  previousPassage: PassageHistoryEntry | null
  /** Reference label for the next verse pre-staged in Preview by follow-along (VRS-347). */
  preStagedNextRef: string | null
  setPreStagedNextRef: (ref: string | null) => void
  /** Last timestamp when VRS-347 detected reading progress on the live verse (for VRS-348). */
  lastVerseReadingAtMs: number | null
  recordVerseReadingActivity: (atMs: number) => void
  /** Previous live Bible translation id for VRS-361 "previous version" voice cue. */
  previousTranslationId: string | null
  setPreviousTranslationId: (id: string | null) => void
  /** Internal sync handler invoked by the presentationStore subscription. */
  recordLiveState: (
    liveSlides: ReturnType<typeof usePresentationStore.getState>['liveSlides'],
    liveSlideId: string | null
  ) => void
  /** Restore the previous scripture passage (direct-live when unfrozen, else Preview). */
  goBackToPreviousPassage: (source?: 'voice') => PassageHistoryEntry | null
  reset: () => void
}

let lastRecordedSignature: string | null = null
let suppressRecord = false

export const useScriptureHistoryStore = create<ScriptureHistoryStoreState>((set, get) => ({
  history: createPassageHistoryState(),
  currentLiveChapterId: null,
  previousPassage: null,
  preStagedNextRef: null,
  lastVerseReadingAtMs: null,
  previousTranslationId: null,

  setPreStagedNextRef: (ref) => {
    if (get().preStagedNextRef !== ref) set({ preStagedNextRef: ref })
  },

  recordVerseReadingActivity: (atMs) => {
    set({ lastVerseReadingAtMs: atMs })
  },

  setPreviousTranslationId: (previousTranslationId) => {
    set({ previousTranslationId })
  },

  recordLiveState: (liveSlides, liveSlideId) => {
    if (suppressRecord) return
    if (!liveSlideId || liveSlides.length === 0) {
      lastRecordedSignature = null
      const { history, currentLiveChapterId } = get()
      if (currentLiveChapterId !== null) {
        set({
          currentLiveChapterId: null,
          previousPassage: peekPreviousPassage(history, null),
          preStagedNextRef: null
        })
      }
      return
    }

    const activeSlide = liveSlides.find((slide) => slide.id === liveSlideId)
    // Ignore intermediate states where `setLiveSlides` updated before `setLiveSlideId`.
    if (!activeSlide) return

    const extracted = extractScripturePassageKey(activeSlide)
    if (!extracted) {
      // Non-scripture slide (song, announcement, media): preserve history stack intact.
      lastRecordedSignature = `non-scripture:${activeSlide.id}`
      const { history, currentLiveChapterId } = get()
      if (currentLiveChapterId !== null) {
        set({
          currentLiveChapterId: null,
          previousPassage: peekPreviousPassage(history, null),
          preStagedNextRef: null
        })
      }
      return
    }

    const signature = `${activeSlide.id}|${extracted.referenceLabel}`
    if (signature === lastRecordedSignature) return
    lastRecordedSignature = signature

    const nextChapterId = passageChapterId(extracted.key)
    const { history } = get()
    const nextHistory = pushPassageHistory(history, {
      referenceLabel: extracted.referenceLabel,
      passageKey: extracted.key,
      slides: liveSlides,
      activeSlideId: activeSlide.id,
      updatedAtMs: Date.now()
    })
    set({
      history: nextHistory,
      currentLiveChapterId: nextChapterId,
      previousPassage: peekPreviousPassage(nextHistory, nextChapterId),
      preStagedNextRef: null
    })
  },

  goBackToPreviousPassage: (source) => {
    const { history, currentLiveChapterId } = get()
    const sendsLive =
      (source === 'voice' || useSettingsStore.getState().presentationMode === 'direct-live') &&
      !useOutputStore.getState().isFrozen

    if (sendsLive) {
      const { nextState, target } = goBackPassageHistory(history, currentLiveChapterId)
      if (!target) return null
      const targetChapterId = passageChapterId(target.passageKey)
      lastRecordedSignature = `${target.activeSlideId}|${target.referenceLabel}`
      set({
        history: nextState,
        currentLiveChapterId: targetChapterId,
        previousPassage: peekPreviousPassage(nextState, targetChapterId),
        preStagedNextRef: null
      })
      suppressRecord = true
      try {
        if (source === 'voice') replaceLiveScripture([...target.slides], target.activeSlideId)
        else applyDoubleClickSlideLive([...target.slides], target.activeSlideId, '')
      } finally {
        suppressRecord = false
      }
      return target
    }

    const target = peekPreviousPassage(history, currentLiveChapterId)
    if (!target) return null
    const presentation = usePresentationStore.getState()
    presentation.setTransientPreviewSlides([...target.slides])
    presentation.clearPreviewSource()
    presentation.setActiveSlideId(target.activeSlideId)
    return target
  },

  reset: () => {
    lastRecordedSignature = null
    set({
      history: createPassageHistoryState(),
      currentLiveChapterId: null,
      previousPassage: null,
      preStagedNextRef: null,
      lastVerseReadingAtMs: null,
      previousTranslationId: null
    })
  }
}))

let subscriptionAttached = false

/** Subscribe `useScriptureHistoryStore` to `usePresentationStore` live slide changes once. */
export function ensureScriptureHistorySubscription(): void {
  if (subscriptionAttached) return
  subscriptionAttached = true
  usePresentationStore.subscribe((state, prev) => {
    if (state.liveSlides === prev.liveSlides && state.liveSlideId === prev.liveSlideId) return
    useScriptureHistoryStore.getState().recordLiveState(state.liveSlides, state.liveSlideId)
  })
}

ensureScriptureHistorySubscription()
