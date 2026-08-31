import React, { useMemo } from 'react'
import { isAutomationEnabled } from '../../../../shared/liveSuggestions/automation'
import { useLiveSuggestionStore } from '../../stores/liveSuggestionStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { useLyricTrackingSession } from '../../hooks/useLyricTrackingSession'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '../ui'
import { SuggestionCardStrip } from '../suggestions/SuggestionCardStrip'
import { OutputPreview } from './OutputPreview'
import { LyricFollowPanel } from './LyricFollowPanel'
import { LyricTrackingDiagnosticsPanel } from './LyricTrackingDiagnosticsPanel'
import { TimeCodeDiagnosticsPanel } from '../timeCode/TimeCodeDiagnosticsPanel'
import { useStabilizedTranscript } from '../../hooks/useStabilizedTranscript'
import { useLiveDiagnosticsFeed } from '../../hooks/useLiveDiagnosticsFeed'
import type { HydratedSuggestion } from '../../../../shared/liveSuggestions/types'
import { buildLyricFollowViewModel } from '../../live/lyricFollowViewModel'

export interface OutputPreviewColumnProps {
  onAcceptSuggestion: (card: HydratedSuggestion) => void
}

/** Right workspace column: preview, lyric follow, and optional scripture suggestions. */
export const OutputPreviewColumn: React.FC<OutputPreviewColumnProps> = ({ onAcceptSuggestion }) => {
  const audioCaptureEnabled = useSettingsStore((state) => state.audioCaptureEnabled)
  const automationLevel = useSettingsStore((state) => state.automationLevel)
  const suggestionCards = useLiveSuggestionStore((state) => state.cards.length)
  const recentSuggestionCards = useLiveSuggestionStore((state) => state.recentCards.length)
  const lyricSession = useLyricTrackingSession()
  const stabilizedSnapshot = useStabilizedTranscript()
  useLiveDiagnosticsFeed(stabilizedSnapshot)

  const suggestionsEnabled = isAutomationEnabled(automationLevel, 'suggestions')
  const showScriptureSuggestions =
    audioCaptureEnabled && suggestionsEnabled && (suggestionCards > 0 || recentSuggestionCards > 0)
  const showLyricFollow = buildLyricFollowViewModel(lyricSession, {
    suggestionsOnlyEnabled: suggestionsEnabled
  }).visible

  const defaultLayout = useMemo((): Record<string, number> => {
    if (showScriptureSuggestions && showLyricFollow) {
      return { 'output-preview': 70, 'lyric-follow': 15, suggestions: 15 }
    }
    if (showScriptureSuggestions) {
      return { 'output-preview': 85, suggestions: 15 }
    }
    if (showLyricFollow) {
      return { 'output-preview': 82, 'lyric-follow': 18 }
    }
    return { 'output-preview': 100 }
  }, [showScriptureSuggestions, showLyricFollow])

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
        {showLyricFollow ? (
          <>
            <ResizableHandle id="lyric-follow-handle" withHandle className="bg-border-subtle" />
            <ResizablePanel
              id="lyric-follow"
              minSize="12%"
              maxSize="32%"
              className="min-h-0 min-w-0"
            >
              <LyricFollowPanel />
            </ResizablePanel>
          </>
        ) : null}
        {showScriptureSuggestions ? (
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
      </ResizablePanelGroup>
      <LyricTrackingDiagnosticsPanel />
      <TimeCodeDiagnosticsPanel />
    </div>
  )
}
