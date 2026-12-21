import { useEffect, useRef } from 'react'
import { extractScripturePassageKey } from '../../../shared/liveSuggestions/passageHistory'
import { getScriptureAutomationSuppression } from '../../../shared/liveSuggestions/scriptureAutomationExecutor'
import { matchInstalledTranslation } from '../../../shared/liveSuggestions/translationMentions'
import {
  VoiceNavigationCueGuard,
  type VoiceNavigationIntent
} from '../../../shared/liveSuggestions/voiceNavigationCues'
import { isScriptureSlide } from '../../../shared/scriptureSlide'
import type { StageNotice } from '../../../shared/types'
import type { TranscriptionHypothesis } from '../../../shared/transcription'
import {
  fetchChapterVerseCount,
  fetchVerseByNumber,
  fetchVersesRangeForTranslation,
  isLiveNavigationStillValid,
  isLiveSongActive,
  presentFetchedVerseIfValid,
  presentFetchedVersesIfValid,
  resolveBookNumber
} from '../live/scriptureNavigation'
import type { ToastType } from '../components/ui/Toast'
import { useBibleStore } from '../stores/bibleStore'
import { useOutputStore } from '../stores/outputStore'
import { usePresentationStore } from '../stores/presentationStore'
import { useScriptureHistoryStore } from '../stores/scriptureHistoryStore'
import { useSettingsStore } from '../stores/settingsStore'

const RECENT_VERSE_READING_WINDOW_MS = 4000

export type VoiceCueToastFn = (message: string, type?: ToastType, duration?: number) => void

export interface VoiceCueExecutionResult {
  readonly executed: boolean
  readonly toastMessage?: string
  readonly toastType?: ToastType
  readonly stageNotice?: StageNotice
}

function translationDisplayLabel(id: string): string {
  const found = useBibleStore.getState().installedBibles.find((b) => b.id === id)
  return found?.id.toUpperCase() || id.toUpperCase()
}

/**
 * Pure intent execution helper exported for unit testing.
 * Returns structured outcome (for VRS-361 toast / stage-notice feedback).
 */
export async function executeVoiceNavigationIntentWithFeedback(
  intent: VoiceNavigationIntent
): Promise<VoiceCueExecutionResult> {
  const presentation = usePresentationStore.getState()
  const liveSlideId = presentation.liveSlideId
  const liveSlides = presentation.liveSlides
  if (!liveSlideId || liveSlides.length === 0) return { executed: false }
  if (!isLiveNavigationStillValid(liveSlideId)) return { executed: false }

  const currentIndex = liveSlides.findIndex((s) => s.id === liveSlideId)
  const currentSlide = currentIndex >= 0 ? liveSlides[currentIndex] : undefined
  if (!currentSlide || !isScriptureSlide(currentSlide)) return { executed: false }

  if (intent.type === 'go_back') {
    return { executed: useScriptureHistoryStore.getState().goBackToPreviousPassage() !== null }
  }

  if (intent.type === 'next_verse') {
    if (currentIndex < liveSlides.length - 1) {
      presentation.nextSlide()
      return { executed: true }
    }
  } else if (intent.type === 'prev_verse') {
    if (currentIndex > 0) {
      presentation.prevSlide()
      return { executed: true }
    }
  }

  const extracted = extractScripturePassageKey(currentSlide)
  if (!extracted) return { executed: false }
  const { key } = extracted

  // VRS-361: Translation switching & previous-translation bounce-back.
  if (intent.type === 'switch_translation' || intent.type === 'prev_translation') {
    const { installedBibles } = useBibleStore.getState()
    const settings = useSettingsStore.getState()
    const rawCurrentId = key.translationId || settings.primaryTranslationId
    if (!rawCurrentId) return { executed: false }
    const installedCurrent = installedBibles.find(
      (b) => b.id.toUpperCase() === rawCurrentId.toUpperCase()
    )
    const currentTranslationId = installedCurrent?.id ?? rawCurrentId
    const currentLabel = translationDisplayLabel(currentTranslationId)

    let targetTranslationId: string
    let targetLabel: string
    if (intent.type === 'prev_translation') {
      const prevId = useScriptureHistoryStore.getState().previousTranslationId
      if (!prevId) return { executed: false }
      const installedPrev = installedBibles.find((b) => b.id.toUpperCase() === prevId.toUpperCase())
      if (!installedPrev) return { executed: false }
      if (installedPrev.id.toUpperCase() === currentTranslationId.toUpperCase()) {
        return { executed: false }
      }
      targetTranslationId = installedPrev.id
      targetLabel = installedPrev.id.toUpperCase()
    } else {
      const matched = matchInstalledTranslation(intent.targetTranslationQuery, installedBibles)
      if (matched.status === 'unrecognized') return { executed: false }
      if (matched.status === 'not_installed') {
        return {
          executed: false,
          toastMessage: `${matched.requestedName} not installed — showing ${currentLabel}`,
          toastType: 'warning',
          stageNotice: {
            text: `Requested: ${matched.requestedName} (not installed) — showing ${currentLabel}`,
            tone: 'warning'
          }
        }
      }
      if (matched.translation.id.toUpperCase() === currentTranslationId.toUpperCase()) {
        return { executed: false }
      }
      targetTranslationId = matched.translation.id
      targetLabel = matched.canonicalCode
    }

    const bookNumber = await resolveBookNumber(key, targetTranslationId)
    if (!bookNumber || !isLiveNavigationStillValid(liveSlideId)) return { executed: false }

    const fetchedRange = await fetchVersesRangeForTranslation(
      targetTranslationId,
      bookNumber,
      key.chapter,
      key.verseStart,
      key.verseEnd
    )
    if (!isLiveNavigationStillValid(liveSlideId)) return { executed: false }
    if (!fetchedRange) {
      return {
        executed: false,
        toastMessage: `${extracted.referenceLabel} not available in ${targetLabel} — showing ${currentLabel}`,
        toastType: 'warning'
      }
    }

    const mode = settings.presentationMode === 'direct-live' ? 'direct-live' : 'preview-live'
    const didPresent = await presentFetchedVersesIfValid(
      fetchedRange,
      liveSlideId,
      targetTranslationId,
      mode
    )
    if (!didPresent) return { executed: false }

    const actuallyWentLive =
      mode === 'direct-live' && useSettingsStore.getState().presentationMode === 'direct-live'
    if (actuallyWentLive) {
      useScriptureHistoryStore.getState().setPreviousTranslationId(currentTranslationId)
      return {
        executed: true,
        toastMessage:
          intent.type === 'prev_translation'
            ? `Voice cue: Back to ${targetLabel}`
            : `Voice cue: Switched to ${targetLabel}`,
        toastType: 'info'
      }
    }
    return {
      executed: true,
      toastMessage: `Voice cue: Staged ${targetLabel} in Preview`,
      toastType: 'info'
    }
  }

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
      return { executed: true }
    }
  }

  const translationId = key.translationId || useSettingsStore.getState().primaryTranslationId
  if (!translationId) return { executed: false }
  const bookNumber = await resolveBookNumber(key, translationId)
  if (!bookNumber || !isLiveNavigationStillValid(liveSlideId)) return { executed: false }

  let targetChapter = key.chapter
  let targetVerse: number | null = null

  switch (intent.type) {
    case 'next_verse':
      targetVerse = key.verseEnd + 1
      break
    case 'prev_verse':
      if (key.verseStart <= 1) return { executed: false }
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
      if (!count || !isLiveNavigationStillValid(liveSlideId)) return { executed: false }
      targetVerse = count
      break
    }
    case 'prev_chapter_start':
      if (key.chapter <= 1) return { executed: false }
      targetChapter = key.chapter - 1
      targetVerse = 1
      break
    case 'prev_chapter_end': {
      if (key.chapter <= 1) return { executed: false }
      targetChapter = key.chapter - 1
      const count = await fetchChapterVerseCount(translationId, bookNumber, targetChapter)
      if (!count || !isLiveNavigationStillValid(liveSlideId)) return { executed: false }
      targetVerse = count
      break
    }
  }

  if (targetVerse === null || targetVerse < 1) return { executed: false }
  const fetched = await fetchVerseByNumber(translationId, bookNumber, targetChapter, targetVerse)
  if (!fetched) return { executed: false }
  return { executed: await presentFetchedVerseIfValid(fetched, liveSlideId) }
}

export async function executeVoiceNavigationIntent(
  intent: VoiceNavigationIntent
): Promise<boolean> {
  return (await executeVoiceNavigationIntentWithFeedback(intent)).executed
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
        installedTranslations: useBibleStore.getState().installedBibles,
        nowMs
      })
      if (!detected) return

      void executeVoiceNavigationIntentWithFeedback(detected.intent)
        .then((result) => {
          if (result.stageNotice) {
            useOutputStore
              .getState()
              .showStageNotice(result.stageNotice.text, { tone: result.stageNotice.tone })
          }
          if (toast) {
            if (result.toastMessage) {
              toast(
                result.toastMessage,
                result.toastType ?? 'info',
                result.toastType === 'warning' ? 4000 : 2000
              )
            } else if (result.executed) {
              toast(`Voice cue: ${detected.label}`, 'info', 2000)
            }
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
