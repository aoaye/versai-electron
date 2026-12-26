import { useAudioCaptureStore } from '../stores/audioCaptureStore'
import { useEffect, useRef } from 'react'
import { isAutomationEnabled } from '../../../shared/liveSuggestions/automation'
import type { LivePatternHint } from '../../../shared/serviceReview/learnedPatterns'
import { useLiveSuggestionStore } from '../stores/liveSuggestionStore'
import { usePresentationStore } from '../stores/presentationStore'
import { useScriptureStore } from '../stores/scriptureStore'
import { useSettingsStore } from '../stores/settingsStore'
import { useStabilizedTranscript } from './useStabilizedTranscript'

/**
 * Quiet advisory hint helper (VRS-464): strictly requires a verified active speaker
 * and installed translations; never mutates Live output.
 */
export async function fetchQuietSpeakerPatternHint(input: {
  activeSpeakerPersonId: string | null | undefined
  speakerVerified: boolean
  installedTranslationIds: readonly string[]
}): Promise<LivePatternHint | null> {
  if (!input.activeSpeakerPersonId?.trim() || !input.speakerVerified) return null
  const res = await window.api?.serviceArchive?.evaluateLivePatternHint?.({
    activeSpeakerPersonId: input.activeSpeakerPersonId,
    speakerVerified: input.speakerVerified,
    installedTranslationIds: [...input.installedTranslationIds]
  })
  return res?.success ? (res.data ?? null) : null
}

/** Wires stabilized transcript → utterance assembler → live retrieval when enabled. */
export function useLiveSuggestions(): void {
  const suggestionId = usePresentationStore(
    (s) => s.liveSlides.find((slide) => slide.id === s.liveSlideId)?.scripture?.suggestionId
  )
  useEffect(() => {
    if (suggestionId) useLiveSuggestionStore.getState().markPresented(suggestionId)
  }, [suggestionId])

  // Immediately clear pending suggestions when an operator dismisses a learned pattern (VRS-464).
  useEffect(() => {
    const onPatternDismissed = (): void => {
      useLiveSuggestionStore.getState().reset()
    }
    window.addEventListener('versai:pattern-dismissed', onPatternDismissed)
    return () => window.removeEventListener('versai:pattern-dismissed', onPatternDismissed)
  }, [])
  const audioCaptureEnabled = useSettingsStore((s) => s.audioCaptureEnabled)
  const automationLevel = useSettingsStore((s) => s.automationLevel)
  const snapshot = useStabilizedTranscript()
  const captureActive = useAudioCaptureStore(
    (s) => s.isCapturing && s.transcriptionPhase === 'running'
  )
  const lastSnapshot = useRef(snapshot)

  const selectionKey = useScriptureStore((s) => JSON.stringify(s.selection.segments))
  const setEnabled = useLiveSuggestionStore((s) => s.setEnabled)
  const ingestSnapshot = useLiveSuggestionStore((s) => s.ingestSnapshot)
  const reset = useLiveSuggestionStore((s) => s.reset)
  const reanchor = useLiveSuggestionStore((s) => s.reanchor)
  const lastSelectionKey = useRef(selectionKey)
  useEffect(() => () => setEnabled(false), [setEnabled])

  useEffect(() => {
    const enabled = audioCaptureEnabled && isAutomationEnabled(automationLevel, 'suggestions')
    setEnabled(enabled)
    if (!enabled || !captureActive) reset()
  }, [audioCaptureEnabled, automationLevel, captureActive, reset, setEnabled])

  useEffect(() => {
    if (lastSelectionKey.current === selectionKey) return
    lastSelectionKey.current = selectionKey
    if (!audioCaptureEnabled || !isAutomationEnabled(automationLevel, 'suggestions')) return
    reanchor()
  }, [audioCaptureEnabled, automationLevel, reanchor, selectionKey])

  useEffect(() => {
    if (lastSnapshot.current === snapshot) return
    lastSnapshot.current = snapshot
    if (captureActive && audioCaptureEnabled && isAutomationEnabled(automationLevel, 'suggestions'))
      ingestSnapshot(snapshot)
  }, [audioCaptureEnabled, automationLevel, captureActive, ingestSnapshot, snapshot])
}
