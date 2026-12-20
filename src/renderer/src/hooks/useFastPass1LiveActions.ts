import { useEffect, useRef } from 'react'
import { extractScripturePassageKey } from '../../../shared/liveSuggestions/passageHistory'
import { getScriptureAutomationSuppression } from '../../../shared/liveSuggestions/scriptureAutomationExecutor'
import {
  VoiceNavigationCueGuard,
  type VoiceNavigationIntent
} from '../../../shared/liveSuggestions/voiceNavigationCues'
import { isScriptureSlide } from '../../../shared/scriptureSlide'
import type { TranscriptionHypothesis } from '../../../shared/transcription'
import {
  fetchChapterVerseCount,
  fetchVerseByNumber,
  isLiveNavigationStillValid,
  isLiveSongActive,
  presentFetchedVerseIfValid,
  resolveBookNumber
} from '../live/scriptureNavigation'
import type { ToastType } from '../components/ui/Toast'
import { useOutputStore } from '../stores/outputStore'
import { usePresentationStore } from '../stores/presentationStore'
import { useScriptureHistoryStore } from '../stores/scriptureHistoryStore'
import { useSettingsStore } from '../stores/settingsStore'

const RECENT_VERSE_READING_WINDOW_MS = 4000

export type VoiceCueToastFn = (message: string, type?: ToastType, duration?: number) => void

/**
 * Pure intent execution helper exported for unit testing.
 * Returns true if a live navigation action succeeded.
 */
export async function executeVoiceNavigationIntent(
  intent: VoiceNavigationIntent
): Promise<boolean> {
  const presentation = usePresentationStore.getState()
  const liveSlideId = presentation.liveSlideId
  const liveSlides = presentation.liveSlides
  if (!liveSlideId || liveSlides.length === 0) return false
  if (!isLiveNavigationStillValid(liveSlideId)) return false

  const currentIndex = liveSlides.findIndex((s) => s.id === liveSlideId)
  const currentSlide = currentIndex >= 0 ? liveSlides[currentIndex] : undefined
  if (!currentSlide || !isScriptureSlide(currentSlide)) return false

  if (intent.type === 'go_back') {
    return useScriptureHistoryStore.getState().goBackToPreviousPassage() !== null
  }

  if (intent.type === 'next_verse') {
    if (currentIndex < liveSlides.length - 1) {
      presentation.nextSlide()
      return true
    }
  } else if (intent.type === 'prev_verse') {
    if (currentIndex > 0) {
      presentation.prevSlide()
      return true
    }
  }

  const extracted = extractScripturePassageKey(currentSlide)
  if (!extracted) return false
  const { key } = extracted

  // Fast path: reuse in-deck slide for jump_to_verse before awaiting book resolution IPC.
  if (intent.type === 'jump_to_verse') {
    const existing = liveSlides.find((slide) => {
      const k = extractScripturePassageKey(slide)?.key
      return (
        k &&
        k.bookKey === key.bookKey &&
        k.chapter === key.chapter &&
        k.verseStart === intent.verse &&
        k.verseEnd === intent.verse
      )
    })
    if (existing) {
      presentation.setLiveSlideId(existing.id)
      return true
    }
  }

  const translationId = key.translationId || useSettingsStore.getState().primaryTranslationId
  if (!translationId) return false
  const bookNumber = await resolveBookNumber(key, translationId)
  if (!bookNumber || !isLiveNavigationStillValid(liveSlideId)) return false

  let targetChapter = key.chapter
  let targetVerse: number | null = null

  switch (intent.type) {
    case 'next_verse':
      targetVerse = key.verseEnd + 1
      break
    case 'prev_verse':
      if (key.verseStart <= 1) return false
      targetVerse = key.verseStart - 1
      break
    case 'jump_to_verse':
      targetVerse = intent.verse
      break
    case 'chapter_start':
      targetVerse = 1
      break
    case 'chapter_end': {
      const count = await fetchChapterVerseCount(translationId, bookNumber, key.chapter)
      if (!count || !isLiveNavigationStillValid(liveSlideId)) return false
      targetVerse = count
      break
    }
    case 'prev_chapter_start':
      if (key.chapter <= 1) return false
      targetChapter = key.chapter - 1
      targetVerse = 1
      break
    case 'prev_chapter_end': {
      if (key.chapter <= 1) return false
      targetChapter = key.chapter - 1
      const count = await fetchChapterVerseCount(translationId, bookNumber, targetChapter)
      if (!count || !isLiveNavigationStillValid(liveSlideId)) return false
      targetVerse = count
      break
    }
  }

  if (targetVerse === null || targetVerse < 1) return false
  const fetched = await fetchVerseByNumber(translationId, bookNumber, targetChapter, targetVerse)
  if (!fetched) return false
  return presentFetchedVerseIfValid(fetched, liveSlideId)
}

/**
 * Fast Pass-1 live action coordinator (VRS-348).
 *
 * Listens directly to `onHypothesis` so voice navigation cues fire on Pass-1 partials
 * and Pass-1 endpoints without waiting for Pass-2 Whisper reconciliation or Qwen SLM polish.
 * (VRS-347 follow-along and `UtteranceAssembler` explicit references automatically benefit
 * from Pass-1 endpoint emission through `TranscriptStabilizer`.)
 */
export function useFastPass1LiveActions(toast?: VoiceCueToastFn): void {
  const enabled = useSettingsStore((s) => s.voiceNavigationCuesEnabled)
  const audioCaptureEnabled = useSettingsStore((s) => s.audioCaptureEnabled)
  const guardRef = useRef<VoiceNavigationCueGuard | null>(null)

  useEffect(() => {
    if (!enabled || !audioCaptureEnabled) {
      guardRef.current?.reset()
      return
    }
    const onHypothesis = window.api?.transcription?.onHypothesis
    if (!onHypothesis) return

    const guard = guardRef.current ?? new VoiceNavigationCueGuard()
    guardRef.current = guard

    const unsub = onHypothesis((hypothesis: TranscriptionHypothesis) => {
      const nowMs = Date.now()
      const output = useOutputStore.getState()
      if (output.isFrozen || output.outputMode !== 'live') return
      if (isLiveSongActive()) return
      if (getScriptureAutomationSuppression().isHeldOrSnoozed(nowMs)) return

      const presentation = usePresentationStore.getState()
      const activeSlide = presentation.liveSlideId
        ? presentation.liveSlides.find((s) => s.id === presentation.liveSlideId)
        : undefined
      const isScriptureLive = isScriptureSlide(activeSlide)
      if (!isScriptureLive) return

      const lastReading = useScriptureHistoryStore.getState().lastVerseReadingAtMs
      const recentlyReadLiveVerse =
        lastReading !== null && nowMs - lastReading <= RECENT_VERSE_READING_WINDOW_MS
      const isEndpointOrFinal = hypothesis.kind === 'final' || hypothesis.isPass1Endpoint === true

      const detected = guard.evaluate(hypothesis.text, {
        enabled: true,
        isScriptureLive,
        precedingSpeechGapMs: hypothesis.precedingSpeechGapMs,
        recentlyReadLiveVerse,
        utteranceId: hypothesis.utteranceId,
        isEndpointOrFinal,
        nowMs
      })
      if (!detected) return

      void executeVoiceNavigationIntent(detected.intent)
        .then((didRun) => {
          if (didRun && toast) {
            toast(`Voice cue: ${detected.label}`, 'info', 2000)
          }
        })
        .catch(() => {
          /* Never surface unhandled rejection on live voice cue path. */
        })
    })
    return () => {
      unsub()
    }
  }, [enabled, audioCaptureEnabled, toast])
}
