import React, { useEffect, useRef } from 'react'
import { EyeSlash } from '@phosphor-icons/react'
import { useStabilizedTranscript } from '../../hooks/useStabilizedTranscript'
import { useAudioCaptureStore } from '../../stores/audioCaptureStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { Button } from '../ui'
import { PANE_DENSITY_CLASS } from './paneDensity'
import { recentCommittedLines } from './liveTranscriptText'

export interface LiveTranscriptPanelProps {
  dragHandle?: React.ReactNode
  collapseControl?: React.ReactNode
  collapsed?: boolean
}

export const LiveTranscriptPanel: React.FC<LiveTranscriptPanelProps> = ({
  dragHandle,
  collapseControl,
  collapsed = false
}) => {
  const snapshot = useStabilizedTranscript()
  const updateSettings = useSettingsStore((state) => state.updateSettings)
  const transcriptionError = useAudioCaptureStore((state) => state.transcriptionError)
  const lines = recentCommittedLines(snapshot.display.committedText)
  const provisional = snapshot.display.provisionalTail.trim()
  const idle = lines.length === 0 && provisional.length === 0
  const bodyRef = useRef<HTMLDivElement>(null)
  const stickToBottomRef = useRef(true)

  useEffect(() => {
    const body = bodyRef.current
    if (!body || !stickToBottomRef.current) return
    body.scrollTop = body.scrollHeight
  }, [lines, provisional, transcriptionError, idle])

  const handleBodyScroll = (): void => {
    const body = bodyRef.current
    if (!body) return
    const distanceFromBottom = body.scrollHeight - body.scrollTop - body.clientHeight
    stickToBottomRef.current = distanceFromBottom < 32
  }

  return (
    <section
      data-testid="live-transcript-panel"
      className="@container flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-background-elevated"
      aria-label="Live transcript"
    >
      <header className="flex shrink-0 items-center justify-between gap-2xs border-b border-border-subtle bg-background-secondary/40 px-md py-sm">
        <div className="flex min-w-0 items-center gap-xs">
          {dragHandle}
          {collapseControl}
          <h2 className="min-w-0 truncate text-[10px] font-bold uppercase tracking-wider text-text-muted">
            <span className={PANE_DENSITY_CLASS.labelVisible}>Live transcript</span>
            <span className={PANE_DENSITY_CLASS.iconOnly} aria-hidden>
              ASR
            </span>
          </h2>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-auto shrink-0 px-2xs py-2xs text-text-muted"
          aria-label="Hide live transcript"
          data-testid="live-transcript-hide"
          onClick={() => {
            void updateSettings({ liveTranscriptVisible: false })
          }}
        >
          <EyeSlash size={12} weight="bold" />
        </Button>
      </header>
      {collapsed ? null : (
        <div
          ref={bodyRef}
          onScroll={handleBodyScroll}
          className={`min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto break-words ${PANE_DENSITY_CLASS.padding}`}
          data-testid="live-transcript-body"
        >
          {transcriptionError ? (
            <p
              className="text-[11px] text-status-danger"
              data-testid="live-transcript-error"
              role="alert"
            >
              {transcriptionError}
            </p>
          ) : idle ? (
            <p className="text-[11px] text-text-muted">Waiting for speech…</p>
          ) : (
            <>
              {lines.length > 0 ? (
                <div
                  data-kind="committed"
                  data-testid="live-transcript-committed"
                  aria-label="Committed transcript"
                  className="text-[12px] leading-snug text-text-primary"
                >
                  {lines.map((line, index) => (
                    <p key={`${index}:${line.slice(0, 24)}`} className="mb-2xs last:mb-0">
                      {line}
                    </p>
                  ))}
                </div>
              ) : null}
              {provisional.length > 0 ? (
                <p
                  data-kind="provisional"
                  data-testid="live-transcript-provisional"
                  aria-label="Provisional transcript"
                  aria-live="polite"
                  className="mt-2xs text-[12px] italic leading-snug text-text-muted"
                >
                  {provisional}
                </p>
              ) : null}
            </>
          )}
        </div>
      )}
    </section>
  )
}
