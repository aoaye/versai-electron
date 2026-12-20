import { useEffect, useRef } from 'react'
import { extractScripturePassageKey } from '../../../shared/liveSuggestions/passageHistory'
import { VerseFollowAlongTracker } from '../../../shared/liveSuggestions/verseFollowAlong'
import { isScriptureSlide } from '../../../shared/scriptureSlide'
import type { ProjectSlide, ScriptureVerseInfo } from '../../../shared/types'
import { applyDoubleClickSlideLive } from '../live/goLiveSequences'
import { useOutputStore } from '../stores/outputStore'
import { usePresentationStore } from '../stores/presentationStore'
import { useScriptureHistoryStore } from '../stores/scriptureHistoryStore'
import { useServiceFlowStore } from '../stores/serviceFlowStore'
import { useSettingsStore } from '../stores/settingsStore'
import { buildScriptureSlidesFromCurrentSettings } from './useAlignedScriptureSlides'

async function fetchNextVerseInfo(slide: ProjectSlide): Promise<{
  verse: ScriptureVerseInfo
  referenceLabel: string
} | null> {
  const api = window.api?.bible
  if (!api?.getVersesByRange) return null
  const extracted = extractScripturePassageKey(slide)
  if (!extracted) return null

  const { key } = extracted
  const translationId = key.translationId || useSettingsStore.getState().primaryTranslationId
  if (!translationId) return null

  let bookNumber: number | null = key.bookNumber ?? null
  if (!bookNumber && api.getBooks) {
    try {
      const booksRes = await api.getBooks(translationId)
      if (booksRes.success && booksRes.data) {
        const targetName = key.bookKey.toLowerCase()
        const found = booksRes.data.find(
          (b) =>
            b.bookName.trim().toLowerCase() === targetName ||
            (b.bookAbbreviation?.toLowerCase() ?? '') === targetName
        )
        bookNumber = found?.bookNumber ?? null
      }
    } catch {
      return null
    }
  }
  if (!bookNumber) return null

  const nextVerseNumber = key.verseEnd + 1
  try {
    const res = await api.getVersesByRange(
      translationId,
      bookNumber,
      key.chapter,
      nextVerseNumber,
      nextVerseNumber
    )
    if (!res.success || !res.data || res.data.length === 0) return null
    const verse = res.data[0]!
    return {
      verse,
      referenceLabel: `${verse.bookName} ${verse.chapter}:${verse.verse}`
    }
  } catch {
    return null
  }
}

function isLiveSongActive(): boolean {
  const flow = useServiceFlowStore.getState()
  if (!flow.liveId) return false
  const liveItem = flow.items.find((item) => item.id === flow.liveId)
  return liveItem?.type === 'song'
}

function isAdvanceStillValid(
  expectedSlideId: string,
  expectedMode: 'pre-stage' | 'auto-advance',
  requireLiveOutput: boolean
): boolean {
  if (usePresentationStore.getState().liveSlideId !== expectedSlideId) return false
  const settings = useSettingsStore.getState()
  if (settings.scriptureFollowAlongMode !== expectedMode) return false
  if (isLiveSongActive()) return false
  if (requireLiveOutput) {
    const output = useOutputStore.getState()
    if (output.isFrozen || output.outputMode !== 'live') return false
  }
  return true
}

/**
 * Pure execution helper exported for unit testing.
 * Returns true if an advance or pre-stage was performed.
 */
export async function executeFollowAlongAdvance(params: {
  mode: 'pre-stage' | 'auto-advance'
  currentSlides: readonly ProjectSlide[]
  currentIndex: number
  currentSlide: ProjectSlide
  fetchedNext: { verse: ScriptureVerseInfo; referenceLabel: string } | null
}): Promise<boolean> {
  const { mode, currentSlides, currentIndex, currentSlide, fetchedNext } = params
  const hasNextInDeck = currentIndex >= 0 && currentIndex < currentSlides.length - 1

  if (mode === 'auto-advance') {
    const output = useOutputStore.getState()
    // Safety gate: never auto-advance when frozen, blacked out, logo-only, or cleared.
    if (output.isFrozen || output.outputMode !== 'live' || isLiveSongActive()) {
      return false
    }
    if (hasNextInDeck) {
      usePresentationStore.getState().nextSlide()
      return true
    }
    if (!fetchedNext) return false
    let nextSlides: ProjectSlide[]
    try {
      nextSlides = await buildScriptureSlidesFromCurrentSettings(
        [fetchedNext.verse],
        fetchedNext.referenceLabel
      )
    } catch {
      return false
    }
    if (nextSlides.length === 0) return false
    // Re-check live slide, mode, song state, and output safety after async IPC/build.
    if (!isAdvanceStillValid(currentSlide.id, 'auto-advance', true)) {
      return false
    }
    applyDoubleClickSlideLive(nextSlides, nextSlides[0]!.id, '')
    return true
  }

  // 'pre-stage': stage N+1 in Preview without changing Live output.
  if (hasNextInDeck) {
    const nextSlide = currentSlides[currentIndex + 1]!
    const presentation = usePresentationStore.getState()
    presentation.setTransientPreviewSlides([...currentSlides])
    presentation.clearPreviewSource()
    presentation.setActiveSlideId(nextSlide.id)
    const nextRef =
      nextSlide.scripture?.primary.reference?.trim() ||
      extractScripturePassageKey(nextSlide)?.referenceLabel ||
      'Next slide'
    useScriptureHistoryStore.getState().setPreStagedNextRef(nextRef)
    return true
  }

  if (!fetchedNext) return false
  let nextSlides: ProjectSlide[]
  try {
    nextSlides = await buildScriptureSlidesFromCurrentSettings(
      [fetchedNext.verse],
      fetchedNext.referenceLabel
    )
  } catch {
    return false
  }
  if (nextSlides.length === 0) return false
  if (!isAdvanceStillValid(currentSlide.id, 'pre-stage', false)) {
    return false
  }
  const presentation = usePresentationStore.getState()
  presentation.setTransientPreviewSlides(nextSlides)
  presentation.clearPreviewSource()
  presentation.setActiveSlideId(nextSlides[0]!.id)
  useScriptureHistoryStore.getState().setPreStagedNextRef(fetchedNext.referenceLabel)
  return true
}

/**
 * Mount once at app root. Listens to stabilized transcript updates only when
 * `audioCaptureEnabled` and `scriptureFollowAlongMode !== 'off'` (VRS-347).
 */
export function useScriptureFollowAlong(): void {
  const mode = useSettingsStore((s) => s.scriptureFollowAlongMode)
  const audioCaptureEnabled = useSettingsStore((s) => s.audioCaptureEnabled)
  const liveSlides = usePresentationStore((s) => s.liveSlides)
  const liveSlideId = usePresentationStore((s) => s.liveSlideId)

  const trackerRef = useRef<VerseFollowAlongTracker | null>(null)
  const lastCommittedRef = useRef('')
  const fetchedNextRef = useRef<{ verse: ScriptureVerseInfo; referenceLabel: string } | null>(null)
  const preStagedForSlideIdRef = useRef<string | null>(null)
  const advancingRef = useRef(false)

  // Re-anchor tracker whenever live slide or mode changes.
  useEffect(() => {
    if (mode === 'off' || !audioCaptureEnabled) {
      trackerRef.current?.reset(null)
      fetchedNextRef.current = null
      preStagedForSlideIdRef.current = null
      useScriptureHistoryStore.getState().setPreStagedNextRef(null)
      return
    }

    const activeSlide =
      liveSlideId && liveSlides.length > 0
        ? (liveSlides.find((slide) => slide.id === liveSlideId) ?? null)
        : null
    if (!activeSlide || !isScriptureSlide(activeSlide) || isLiveSongActive()) {
      trackerRef.current?.reset(null)
      fetchedNextRef.current = null
      preStagedForSlideIdRef.current = null
      useScriptureHistoryStore.getState().setPreStagedNextRef(null)
      return
    }

    const tracker = trackerRef.current ?? new VerseFollowAlongTracker()
    trackerRef.current = tracker
    const currentIndex = liveSlides.findIndex((slide) => slide.id === activeSlide.id)
    const nextInDeck =
      currentIndex >= 0 && currentIndex < liveSlides.length - 1
        ? liveSlides[currentIndex + 1]!
        : null
    const currentVerseText = activeSlide.scripture?.primary.text ?? activeSlide.text ?? ''
    const nextInDeckText = nextInDeck
      ? (nextInDeck.scripture?.primary.text ?? nextInDeck.text ?? '')
      : null

    fetchedNextRef.current = null
    preStagedForSlideIdRef.current = null
    useScriptureHistoryStore.getState().setPreStagedNextRef(null)
    tracker.reset({
      slideId: activeSlide.id,
      currentVerseText,
      nextVerseText: nextInDeckText,
      anchoredAtMs: Date.now(),
      baselineCommittedText: lastCommittedRef.current
    })

    if (nextInDeck) return

    let cancelled = false
    void fetchNextVerseInfo(activeSlide).then((fetched) => {
      if (cancelled || !fetched) return
      fetchedNextRef.current = fetched
      if (tracker.getAnchorSlideId() === activeSlide.id) {
        tracker.setNextVerseText(fetched.verse.text)
      }
    })
    return () => {
      cancelled = true
    }
  }, [mode, audioCaptureEnabled, liveSlides, liveSlideId])

  // Subscribe to stabilized transcripts only when follow-along is enabled and capture is on.
  useEffect(() => {
    if (mode === 'off' || !audioCaptureEnabled) return
    const onStabilized = window.api?.transcription?.onStabilized
    if (!onStabilized) return

    const unsub = onStabilized((snapshot) => {
      const committedText = snapshot.display.committedText
      lastCommittedRef.current = committedText
      const tracker = trackerRef.current
      if (!tracker || advancingRef.current) return

      const currentState = usePresentationStore.getState()
      const currentSlideId = currentState.liveSlideId
      if (!currentSlideId || isLiveSongActive()) return
      if (mode === 'pre-stage' && preStagedForSlideIdRef.current === currentSlideId) return

      const currentIndex = currentState.liveSlides.findIndex((s) => s.id === currentSlideId)
      const currentSlide = currentIndex >= 0 ? currentState.liveSlides[currentIndex] : undefined
      if (!currentSlide || !isScriptureSlide(currentSlide)) return

      const hasNextInDeck = currentIndex >= 0 && currentIndex < currentState.liveSlides.length - 1
      // Do not consume/reset the tracker when output is blocked or N+1 is not available yet.
      if (!hasNextInDeck && !fetchedNextRef.current) return
      if (mode === 'auto-advance') {
        const output = useOutputStore.getState()
        if (output.isFrozen || output.outputMode !== 'live') return
      }

      const decision = tracker.ingest({
        committedText,
        provisionalTail: snapshot.display.provisionalTail,
        nowMs: Date.now()
      })
      if (decision.action !== 'advance') return

      // Immediately clear anchor to prevent double-advance while async build/transition runs.
      tracker.reset(null)
      advancingRef.current = true

      void executeFollowAlongAdvance({
        mode,
        currentSlides: currentState.liveSlides,
        currentIndex,
        currentSlide,
        fetchedNext: fetchedNextRef.current
      })
        .then((didAdvance) => {
          if (didAdvance && mode === 'pre-stage') {
            preStagedForSlideIdRef.current = currentSlideId
          }
        })
        .catch(() => {
          /* Never surface unhandled rejection on live follow-along path. */
        })
        .finally(() => {
          advancingRef.current = false
        })
    })
    return () => {
      unsub()
    }
  }, [mode, audioCaptureEnabled])
}
