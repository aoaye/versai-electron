import { useEffect } from 'react'
import {
  modeFromProjectItemType,
  recentTokensFromCommitted
} from '../../../shared/transcriptionContext'
import { useServiceFlowStore } from '../stores/serviceFlowStore'
import { useLiveSuggestionStore } from '../stores/liveSuggestionStore'
import { useSettingsStore } from '../stores/settingsStore'

/** Pushes agenda/mode/recent layers. Does not start or stop the engine. */
export function useTranscriptionContext(): void {
  const audioCaptureEnabled = useSettingsStore((state) => state.audioCaptureEnabled)
  const terms = useSettingsStore((s) => s.reviewVocabulary)
  const items = useServiceFlowStore((state) => state.items)
  const activeId = useServiceFlowStore((state) => state.activeId)
  const liveId = useServiceFlowStore((state) => state.liveId)

  useEffect(() => {
    if (!window.api?.transcription || !audioCaptureEnabled) return
    // Prefer live output over preview selection (activeId) for mode/current.
    const focusId = liveId || activeId
    const focus = items.find((item) => item.id === focusId)
    const bookName = focus?.scriptureSelection?.segments[0]?.bookName
    const current = [focus?.title, bookName].filter((term): term is string =>
      Boolean(term && term.trim())
    )
    void window.api.transcription.updateContext({
      session: [
        ...(terms ?? []),
        ...items.map((item) => item.title).filter((title) => title.trim())
      ],
      mode: modeFromProjectItemType(focus?.type),
      current
    })
  }, [audioCaptureEnabled, items, activeId, liveId, terms])

  useEffect(() => {
    if (!window.api?.transcription || !audioCaptureEnabled) return
    return window.api.transcription.onStabilized((snapshot) => {
      if (!snapshot.revision) return
      void window.api.transcription.updateContext({
        recent: recentTokensFromCommitted(snapshot.display.committedText)
      })
    })
  }, [audioCaptureEnabled])

  useEffect(() => {
    const onMemory = window.api?.speakerMemory?.onSuggestion
    if (!onMemory || !audioCaptureEnabled) return
    return onMemory((event) => {
      void useLiveSuggestionStore.getState().injectMemorySuggestion(event)
    })
  }, [audioCaptureEnabled])
}
