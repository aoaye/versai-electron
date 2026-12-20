import { useEffect, useRef } from 'react'
import { isAutomationEnabled } from '../../../shared/liveSuggestions/automation'
import { useLiveSuggestionStore } from '../stores/liveSuggestionStore'
import { usePresentationStore } from '../stores/presentationStore'
import { useScriptureStore } from '../stores/scriptureStore'
import { useSettingsStore } from '../stores/settingsStore'
import { useStabilizedTranscript } from './useStabilizedTranscript'

/** Wires stabilized transcript → utterance assembler → live retrieval when enabled. */
export function useLiveSuggestions(): void {
  const suggestionId = usePresentationStore(
    (s) => s.liveSlides.find((slide) => slide.id === s.liveSlideId)?.scripture?.suggestionId
  )
  useEffect(() => {
    if (suggestionId) useLiveSuggestionStore.getState().markPresented(suggestionId)
  }, [suggestionId])
  const audioCaptureEnabled = useSettingsStore((s) => s.audioCaptureEnabled)
  const automationLevel = useSettingsStore((s) => s.automationLevel)
  const snapshot = useStabilizedTranscript()
  const selectionKey = useScriptureStore((s) => JSON.stringify(s.selection.segments))
  const setEnabled = useLiveSuggestionStore((s) => s.setEnabled)
  const ingestSnapshot = useLiveSuggestionStore((s) => s.ingestSnapshot)
  const reset = useLiveSuggestionStore((s) => s.reset)
  const reanchor = useLiveSuggestionStore((s) => s.reanchor)
  const lastSelectionKey = useRef(selectionKey)

  useEffect(() => {
    const enabled = audioCaptureEnabled && isAutomationEnabled(automationLevel, 'suggestions')
    setEnabled(enabled)
    if (!enabled) reset()
  }, [audioCaptureEnabled, automationLevel, reset, setEnabled])

  useEffect(() => {
    if (lastSelectionKey.current === selectionKey) return
    lastSelectionKey.current = selectionKey
    if (!audioCaptureEnabled || !isAutomationEnabled(automationLevel, 'suggestions')) return
    reanchor()
  }, [audioCaptureEnabled, automationLevel, reanchor, selectionKey])

  useEffect(() => {
    if (!audioCaptureEnabled || !isAutomationEnabled(automationLevel, 'suggestions')) return
    ingestSnapshot(snapshot)
  }, [audioCaptureEnabled, automationLevel, ingestSnapshot, snapshot])
}
