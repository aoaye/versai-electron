import React, { useMemo } from 'react'
import { isAutomationEnabled } from '../../../../shared/liveSuggestions/automation'
import { useLiveSuggestionStore } from '../../stores/liveSuggestionStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '../ui'
import { LiveDiagnosticsPanel } from '../suggestions/LiveDiagnosticsPanel'
import { SuggestionCardStrip } from '../suggestions/SuggestionCardStrip'
import { LiveTranscriptPanel } from './LiveTranscriptPanel'
import { OutputPreview } from './OutputPreview'
import { useStabilizedTranscript } from '../../hooks/useStabilizedTranscript'
import { useLiveDiagnosticsFeed } from '../../hooks/useLiveDiagnosticsFeed'
import type { HydratedSuggestion } from '../../../../shared/liveSuggestions/types'

const LAYOUT_PREVIEW_TRANSCRIPT = { 'output-preview': 68, 'live-transcript': 32 } as const
const LAYOUT_WITH_SUGGESTIONS = {
  'output-preview': 55,
  suggestions: 15,
  'live-transcript': 30
} as const

export interface OutputPreviewColumnProps {
  onAcceptSuggestion: (card: HydratedSuggestion) => void
}

/** Right workspace column: preview, optional suggestions, optional transcript and diagnostics. */
export const OutputPreviewColumn: React.FC<OutputPreviewColumnProps> = ({ onAcceptSuggestion }) => {
  const liveTranscriptVisible = useSettingsStore((state) => state.liveTranscriptVisible)
  const diagnosticsEnabled = useSettingsStore((state) => state.liveSuggestionDiagnosticsEnabled)
  const audioCaptureEnabled = useSettingsStore((state) => state.audioCaptureEnabled)
  const automationLevel = useSettingsStore((state) => state.automationLevel)
  const suggestionCards = useLiveSuggestionStore((state) => state.cards.length)
  const recentSuggestionCards = useLiveSuggestionStore((state) => state.recentCards.length)
  const stabilizedSnapshot = useStabilizedTranscript()
  useLiveDiagnosticsFeed(stabilizedSnapshot)

  const suggestionsEnabled =
    audioCaptureEnabled && isAutomationEnabled(automationLevel, 'suggestions')
  const showSuggestionsPanel =
    suggestionsEnabled && (suggestionCards > 0 || recentSuggestionCards > 0)

  const defaultLayout = useMemo((): Record<string, number> => {
    if (!liveTranscriptVisible) {
      return showSuggestionsPanel
        ? { 'output-preview': 85, suggestions: 15 }
        : { 'output-preview': 100 }
    }
    return showSuggestionsPanel ? { ...LAYOUT_WITH_SUGGESTIONS } : { ...LAYOUT_PREVIEW_TRANSCRIPT }
  }, [liveTranscriptVisible, showSuggestionsPanel])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ResizablePanelGroup
        id="output-preview-column"
        orientation="vertical"
        className="h-full min-h-0"
        defaultLayout={defaultLayout}
      >
        <ResizablePanel id="output-preview" minSize="40%" className="min-h-0 min-w-0">
          <OutputPreview />
        </ResizablePanel>
        {showSuggestionsPanel ? (
          <>
            <ResizableHandle id="suggestions-handle" withHandle className="bg-border-subtle" />
            <ResizablePanel
              id="suggestions"
              minSize="10%"
              maxSize="28%"
              className="min-h-0 min-w-0"
            >
              <SuggestionCardStrip onAccept={onAcceptSuggestion} />
            </ResizablePanel>
          </>
        ) : null}
        {liveTranscriptVisible ? (
          <>
            <ResizableHandle id="live-transcript-handle" withHandle className="bg-border-subtle" />
            <ResizablePanel id="live-transcript" minSize="18%" className="min-h-0 min-w-0">
              <LiveTranscriptPanel />
            </ResizablePanel>
          </>
        ) : null}
      </ResizablePanelGroup>
      {diagnosticsEnabled && audioCaptureEnabled ? <LiveDiagnosticsPanel /> : null}
    </div>
  )
}
