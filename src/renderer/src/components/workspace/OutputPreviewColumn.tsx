import React from 'react'
import { useSettingsStore } from '../../stores/settingsStore'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '../ui'
import { LiveTranscriptPanel } from './LiveTranscriptPanel'
import { OutputPreview } from './OutputPreview'

const COLUMN_LAYOUT = { 'output-preview': 68, 'live-transcript': 32 } as const

/** Right workspace column: preview plus optional nested live transcript (VRS-139). */
export const OutputPreviewColumn: React.FC = () => {
  const liveTranscriptVisible = useSettingsStore((state) => state.liveTranscriptVisible)

  return (
    <ResizablePanelGroup
      id="output-preview-column"
      orientation="vertical"
      className="h-full min-h-0"
      defaultLayout={COLUMN_LAYOUT}
    >
      <ResizablePanel id="output-preview" minSize="40%" className="min-h-0 min-w-0">
        <OutputPreview />
      </ResizablePanel>
      {liveTranscriptVisible ? (
        <>
          <ResizableHandle id="live-transcript-handle" withHandle className="bg-border-subtle" />
          <ResizablePanel id="live-transcript" minSize="18%" className="min-h-0 min-w-0">
            <LiveTranscriptPanel />
          </ResizablePanel>
        </>
      ) : null}
    </ResizablePanelGroup>
  )
}
