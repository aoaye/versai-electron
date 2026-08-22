import React from 'react'
import { useSettingsStore } from '../../stores/settingsStore'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '../ui'
import { LiveDiagnosticsPanel } from '../suggestions/LiveDiagnosticsPanel'
import { SuggestionCardStrip } from '../suggestions/SuggestionCardStrip'
import { LiveTranscriptPanel } from './LiveTranscriptPanel'
import { OutputPreview } from './OutputPreview'
import type { HydratedSuggestion } from '../../../../shared/liveSuggestions/types'

const COLUMN_LAYOUT = { 'output-preview': 58, 'live-transcript': 22, suggestions: 20 } as const

export interface OutputPreviewColumnProps {
  onAcceptSuggestion: (card: HydratedSuggestion) => void
}

/** Right workspace column: preview, suggestions, optional transcript and diagnostics. */
export const OutputPreviewColumn: React.FC<OutputPreviewColumnProps> = ({ onAcceptSuggestion }) => {
  const liveTranscriptVisible = useSettingsStore((state) => state.liveTranscriptVisible)
  const diagnosticsEnabled = useSettingsStore((state) => state.liveSuggestionDiagnosticsEnabled)
  const audioCaptureEnabled = useSettingsStore((state) => state.audioCaptureEnabled)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ResizablePanelGroup
        id="output-preview-column"
        orientation="vertical"
        className="min-h-0 flex-1"
        defaultLayout={
          liveTranscriptVisible
            ? COLUMN_LAYOUT
            : { 'output-preview': 72, 'live-transcript': 0, suggestions: 28 }
        }
      >
        <ResizablePanel id="output-preview" minSize="35%" className="min-h-0 min-w-0">
          <OutputPreview />
        </ResizablePanel>
        <ResizableHandle id="suggestions-handle" withHandle className="bg-border-subtle" />
        <ResizablePanel id="suggestions" minSize="12%" className="min-h-0 min-w-0">
          <SuggestionCardStrip onAccept={onAcceptSuggestion} />
        </ResizablePanel>
        {liveTranscriptVisible ? (
          <>
            <ResizableHandle id="live-transcript-handle" withHandle className="bg-border-subtle" />
            <ResizablePanel id="live-transcript" minSize="12%" className="min-h-0 min-w-0">
              <LiveTranscriptPanel />
            </ResizablePanel>
          </>
        ) : null}
      </ResizablePanelGroup>
      {diagnosticsEnabled && audioCaptureEnabled ? <LiveDiagnosticsPanel /> : null}
    </div>
  )
}
