import { useEffect, useRef } from 'react'
import { extractScripturePassageKey } from '../../../shared/liveSuggestions/passageHistory'
import { getScriptureAutomationSuppression } from '../../../shared/liveSuggestions/scriptureAutomationExecutor'
import {
  DEFAULT_VERSE_FOLLOW_ALONG_CONFIG,
  VerseFollowAlongTracker,
  normalizeVerseTokens
} from '../../../shared/liveSuggestions/verseFollowAlong'
import { createScripturePreviewSource } from '../../../shared/presentationSource'
import { isScriptureSlide } from '../../../shared/scriptureSlide'
import type { DisplayTranscript } from '../../../shared/transcriptStabilization'
import type { ProjectSlide } from '../../../shared/types'
import { stepLiveScripture } from '../live/goLiveSequences'
import {
  fetchNextVerseForSlide,
  isLiveNavigationStillValid,
  isLiveSongActive,
  presentFetchedVersesIfValid,
  type FetchedScriptureVerse
} from '../live/scriptureNavigation'
import { useOutputStore } from '../stores/outputStore'
import { usePresentationStore } from '../stores/presentationStore'
import { useScriptureHistoryStore } from '../stores/scriptureHistoryStore'
import { useServiceFlowStore } from '../stores/serviceFlowStore'
import { useSettingsStore } from '../stores/settingsStore'
import { buildScriptureSlidesFromCurrentSettings } from './useAlignedScriptureSlides'

export async function executeFollowAlongAdvance(params: {
  mode: 'pre-stage' | 'auto-advance'
  currentSlides: readonly ProjectSlide[]
  currentIndex: number
  currentSlide: ProjectSlide
  fetchedNext: FetchedScriptureVerse | null
  stillCurrent?: () => boolean
  beforeStage?: () => void
}): Promise<boolean> {
  const { mode, currentSlides, currentIndex, currentSlide, fetchedNext } = params
  const valid = (): boolean =>
    isLiveNavigationStillValid(currentSlide.id) && (params.stillCurrent?.() ?? true)
  if (!valid() || currentIndex < 0 || currentSlides[currentIndex] !== currentSlide) return false
  let next = currentSlides[currentIndex + 1]
  let slides = currentSlides
  if (next) {
    if (!isScriptureSlide(next)) return false
    if (mode === 'auto-advance') return stepLiveScripture(next, 'next')
  } else {
    if (!fetchedNext) return false
    const { verse, referenceLabel } = fetchedNext
    if (mode === 'auto-advance') {
      return presentFetchedVersesIfValid(
        { verses: [verse], referenceLabel },
        verse.translationId,
        valid
      )
    }
    try {
      slides = await buildScriptureSlidesFromCurrentSettings([verse], referenceLabel)
    } catch {
      return false
    }
    next = slides[0]
    if (!next || !valid()) return false
  }

  const ref =
    next.scripture?.primary.reference?.trim() ||
    extractScripturePassageKey(next)?.referenceLabel ||
    'Next slide'
  params.beforeStage?.()
  usePresentationStore.setState({
    transientPreviewSlides: [...slides],
    previewLockedToLive: false,
    activeSlideId: next.id,
    previewSource: createScripturePreviewSource(next.id, ref, next.id)
  })
  useScriptureHistoryStore.getState().setPreStagedNextRef(ref)
  return true
}

function displayPosition({ committedText, provisionalTail }: DisplayTranscript): number {
  return committedText.length + (committedText && provisionalTail ? 1 : 0) + provisionalTail.length
}

// Keep the anchor in the stabilizer's absolute display coordinates. A rolling
// text suffix can move when a partial is revised and replay pre-take speech.
function speechAfter(committed: string, provisional: string, offset: number): string {
  const start = Math.max(offset, committed.length - 1200)
  const tail =
    committed.slice(start) +
    ' ' +
    provisional.slice(Math.max(0, offset - committed.length - (committed ? 1 : 0)))
  return normalizeVerseTokens(tail.slice(-1200)).slice(-120).join(' ')
}

const verseText = (slide: ProjectSlide): string => slide.scripture?.primary.text ?? slide.text ?? ''

/** One subscription while enabled. Each Live take owns its pending fetch and build. */
export function useScriptureFollowAlong(): void {
  const mode = useSettingsStore((s) => s.scriptureFollowAlongMode)
  const enabled = useSettingsStore((s) => s.audioCaptureEnabled)
  const position = useRef(0)

  useEffect(() => {
    if (!enabled || mode === 'off') return
    const activeMode = mode
    const api = window.api?.transcription
    if (!api?.onStabilized) return
    const suppression = getScriptureAutomationSuppression()
    const tracker = new VerseFollowAlongTracker()
    let generation = 0
    let pause = suppression.pauseVersion
    let receive: (text: string) => void = () => {}

    let baseline = position.current
    let lastSpeech = ''
    let staging = false
    function anchor(): void {
      const ticket = ++generation
      baseline = position.current
      lastSpeech = ''
      staging = false
      pause = suppression.pauseVersion
      receive = () => {}
      useScriptureHistoryStore.getState().setPreStagedNextRef(null)
      const { liveSlides, liveSlideId } = usePresentationStore.getState()
      const index = liveSlides.findIndex((s) => s.id === liveSlideId)
      const slide = liveSlides[index]
      if (!slide || !isScriptureSlide(slide) || !isLiveNavigationStillValid(liveSlideId)) return
      const next = liveSlides[index + 1]
      if (next && !isScriptureSlide(next)) return
      const current = (): boolean => {
        const settings = useSettingsStore.getState()
        return (
          ticket === generation &&
          pause === suppression.pauseVersion &&
          !suppression.isHeldOrSnoozed(Date.now()) &&
          settings.audioCaptureEnabled &&
          settings.scriptureFollowAlongMode === mode &&
          isLiveNavigationStillValid(liveSlideId)
        )
      }
      tracker.reset({
        slideId: slide.id,
        currentVerseText: verseText(slide),
        nextVerseText: next ? verseText(next) : null,
        anchoredAtMs: Date.now(),
        baselineCommittedText: ''
      })
      let loading = false
      let busy = false
      let fetched: FetchedScriptureVerse | null = null
      let pending: { text: string; at: number } | undefined
      let retryAfter = 0
      function load(): void {
        if (loading || Date.now() < retryAfter) return
        loading = true
        void fetchNextVerseForSlide(slide!)
          .catch(() => null)
          .then((result) => {
            loading = false
            retryAfter = Date.now() + 2000
            if (!current() || !result?.verse?.text?.trim()) return
            fetched = result
            tracker.setNextVerseText(result.verse.text)
            if (pending && pending.text === lastSpeech && Date.now() - pending.at <= 2000)
              processSpeech(pending.text, pending.at)
            pending = undefined
          })
      }
      function processSpeech(text: string, at: number): void {
        if (!current() || busy) return
        if (!next && !fetched) {
          pending = { text, at }
          load()
          return
        }
        const decision = tracker.ingest({ committedText: text, provisionalTail: '', nowMs: at })
        if (decision.tailCoverage >= 0.6)
          useScriptureHistoryStore.getState().recordVerseReadingActivity(at)
        if (decision.action !== 'advance') return
        busy = true
        void executeFollowAlongAdvance({
          mode: activeMode,
          currentSlides: liveSlides,
          currentIndex: index,
          currentSlide: slide!,
          fetchedNext: fetched,
          // A revision withdrawing the opening invalidates an in-flight build.
          stillCurrent: () =>
            current() &&
            Date.now() - at <= 2000 &&
            (text === lastSpeech ||
              (' ' + lastSpeech + ' ').includes(
                ' ' +
                  text
                    .split(' ')
                    .slice(-DEFAULT_VERSE_FOLLOW_ALONG_CONFIG.recentSearchWords)
                    .join(' ') +
                  ' '
              )),
          beforeStage: () => {
            staging = true
          }
        })
          .catch(() => false)
          .then((done) => {
            busy = done
            if (generation === ticket) staging = false
          })
      }
      receive = (text) => processSpeech(text, Date.now())
      if (!next) load()
    }

    anchor()
    let heard = false
    let seeding = !!api.getStabilized
    const subscriptions = [
      usePresentationStore.subscribe((s, prev) => {
        if (
          s.liveSlides !== prev.liveSlides ||
          s.liveSlideId !== prev.liveSlideId ||
          (mode === 'pre-stage' &&
            !staging &&
            (s.activeSlideId !== prev.activeSlideId ||
              s.transientPreviewSlides !== prev.transientPreviewSlides))
        )
          anchor()
      }),
      useServiceFlowStore.subscribe((s, prev) => {
        if (
          s.liveId !== prev.liveId ||
          (s.items !== prev.items &&
            isLiveSongActive() !== (prev.items.find((i) => i.id === prev.liveId)?.type === 'song'))
        )
          anchor()
      }),
      useOutputStore.subscribe((s, prev) => {
        if (s.outputMode !== prev.outputMode || s.isFrozen !== prev.isFrozen) anchor()
      }),
      useSettingsStore.subscribe((s, prev) => {
        if (
          s.audioCaptureEnabled !== prev.audioCaptureEnabled ||
          s.scriptureFollowAlongMode !== prev.scriptureFollowAlongMode
        )
          anchor()
      }),
      api.onStabilized(({ display }) => {
        heard = true
        const { committedText, provisionalTail } = display
        const end = displayPosition(display)
        const paused = suppression.isHeldOrSnoozed(Date.now())
        if (pause !== suppression.pauseVersion) anchor()
        position.current = end
        if (!end || paused || seeding) {
          seeding = false
          baseline = end
          lastSpeech = ''
          if (!end) anchor()
          return
        }
        const text = speechAfter(committedText, provisionalTail, baseline)
        if (lastSpeech === text) return
        lastSpeech = text
        if (text) receive(text)
      })
    ]
    void api
      .getStabilized?.()
      .then((result) => {
        if (heard || !result.success || !result.data) return
        seeding = false
        const { display } = result.data
        position.current = displayPosition(display)
        baseline = position.current
      })
      .catch(() => {})
    return () => {
      heard = true
      generation++
      for (const unsubscribe of subscriptions) unsubscribe()
      useScriptureHistoryStore.getState().setPreStagedNextRef(null)
    }
  }, [enabled, mode])
}
