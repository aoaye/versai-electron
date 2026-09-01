import React, { useEffect, useRef } from 'react'
import { useStabilizedTranscript } from '../../hooks/useStabilizedTranscript'
import { useAudioCaptureStore } from '../../stores/audioCaptureStore'
import { LiveDiagnosticsPanel } from '../suggestions/LiveDiagnosticsPanel'
import { recentCommittedLines } from './liveTranscriptText'

export interface LiveTranscriptPanelProps {
  /** @deprecated Left-panel collapse — Dockview owns visibility (VRS-196). */
  collapsed?: boolean
}

export const LiveTranscriptPanel: React.FC<LiveTranscriptPanelProps> = ({ collapsed = false }) => {
  const snapshot = useStabilizedTranscript()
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
      {collapsed ? null : (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div
            ref={bodyRef}
            onScroll={handleBodyScroll}
            className={`min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto break-words p-2xs @[301px]:p-xs`}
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
          <LiveDiagnosticsPanel embedded />
        </div>
      )}
    </section>
  )
}
