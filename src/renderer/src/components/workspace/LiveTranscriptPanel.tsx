import { createPortal } from 'react-dom'
import { ArrowSquareOut } from '@phosphor-icons/react'
import { useLyricTrackingSession } from '../../hooks/useLyricTrackingSession'
import { isAutomationEnabled } from '../../../../shared/liveSuggestions/automation'
import { useServiceRecordingStore } from '../../stores/serviceRecordingStore'
import { Button } from '../ui/Button'
import { useSettingsStore } from '../../stores/settingsStore'
import { Microphone, MicrophoneSlash, Waveform } from '@phosphor-icons/react'
import { detectMentionedTranslation } from '../../../../shared/liveSuggestions/translationMentions'
import React, { useCallback, useMemo } from 'react'
import type { HydratedSuggestion } from '../../../../shared/liveSuggestions/types'
import { useStabilizedTranscript } from '../../hooks/useStabilizedTranscript'
import { useAudioCaptureStore } from '../../stores/audioCaptureStore'
import { useLiveSuggestionStore } from '../../stores/liveSuggestionStore'
import { SuggestionCardStrip } from '../suggestions/SuggestionCardStrip'
import { recentCommittedLines } from './liveTranscriptText'

const TranscriptSuggestions = React.memo(SuggestionCardStrip)

export interface LiveTranscriptPanelProps {
  /** @deprecated Left-panel collapse — Dockview owns visibility (VRS-196). */
  collapsed?: boolean
  separateSuggestions?: boolean
  onShowSuggestions?: () => void
  onAcceptSuggestion?: (card: HydratedSuggestion) => void
  onAddSuggestionToAgenda?: (card: HydratedSuggestion) => void
}

export const LiveTranscriptPanel: React.FC<LiveTranscriptPanelProps> = ({
  collapsed = false,
  separateSuggestions = false,
  onShowSuggestions,
  onAcceptSuggestion,
  onAddSuggestionToAgenda
}) => {
  const snapshot = useStabilizedTranscript()
  const recording = useServiceRecordingStore((s) => s.active)
  const enabled = useSettingsStore((s) => s.audioCaptureEnabled)
  const updateSettings = useSettingsStore((s) => s.updateSettings)
  const capturing = useAudioCaptureStore((s) => s.isCapturing)
  const transcriptionPhase = useAudioCaptureStore((s) => s.transcriptionPhase)
  const transcriptionError = useAudioCaptureStore(
    (s) => s.transcriptionError ?? (enabled ? s.error : null)
  )
  const [toggleError, setToggleError] = React.useState(false)
  const [pending, setPending] = React.useState(false)
  const toggleCapture = async (): Promise<void> => {
    setPending(true)
    setToggleError(false)
    try {
      await updateSettings({ audioCaptureEnabled: !enabled })
    } catch {
      setToggleError(true)
    } finally {
      setPending(false)
    }
  }
  const [host, setHost] = React.useState<HTMLElement | null>(null)
  const [recentHost, setRecentHost] = React.useState<HTMLDivElement | null>(null)
  const level = useSettingsStore((s) => s.automationLevel)
  const slim =
    useLyricTrackingSession().health === 'ACTIVE' ||
    separateSuggestions ||
    isAutomationEnabled(level, 'auto_display_scripture')
  React.useLayoutEffect(() => {
    const find = (): void => setHost(document.getElementById('transcript-actions'))
    find()
    const observer = new MutationObserver(find)
    const root = document.querySelector('[data-testid="dockview-workspace"]')
    if (root) observer.observe(root, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [])
  React.useEffect(() => {
    if (!host || !slim) return
    host.dispatchEvent(new CustomEvent('transcript-height', { detail: true }))
    return () => {
      host.dispatchEvent(new CustomEvent('transcript-height', { detail: false }))
    }
  }, [host, slim])
  const controls = (
    <div className="flex shrink-0 items-center gap-1 whitespace-nowrap">
      <Button
        variant="secondary"
        size="xs"
        type="button"
        disabled={pending}
        onClick={() => void toggleCapture()}
        aria-pressed={enabled}
        aria-label={enabled ? 'Stop transcription' : 'Start transcription'}
        title={`${enabled ? 'Stop' : 'Start'} transcription. Changing this also affects live suggestions and audio timecode.${!enabled && recording ? ' Recording continues.' : ''}`}
        className="inline-flex items-center gap-1 rounded-md border border-border-subtle px-2 py-1 text-xs text-text-primary hover:bg-action-primary/10 focus-visible:outline"
      >
        {enabled ? <Microphone size={16} aria-hidden /> : <MicrophoneSlash size={16} aria-hidden />}
        <span className="hidden @[720px]:inline">{enabled ? 'Stop' : 'Start'} transcription</span>
      </Button>
      <span role="status" className="text-xs text-text-secondary">
        {!enabled
          ? recording
            ? 'Transcription off · Recording continues'
            : 'Off'
          : transcriptionError
            ? 'Check input'
            : transcriptionPhase === 'loading'
              ? 'Loading model…'
              : capturing
                ? null
                : 'Starting…'}
      </span>
      {onShowSuggestions && (
        <Button
          variant="ghost"
          size="xs"
          type="button"
          aria-label="Suggestions"
          onClick={onShowSuggestions}
          title="Open scripture suggestions in a separate panel"
        >
          <ArrowSquareOut size={14} />
          <span className="transcript-action-label">Suggestions</span>
        </Button>
      )}
      <div ref={setRecentHost} />
    </div>
  )
  const tickerError = toggleError
    ? 'Could not save microphone settings. Check Live Audio & AI.'
    : transcriptionError
  const provisional = snapshot.display.provisionalTail.trim()
  const maxCommittedLines = provisional.length > 0 || tickerError ? 1 : 2
  const committedText = snapshot.display.committedText
  const lines = useMemo(
    () => recentCommittedLines(committedText, maxCommittedLines),
    [committedText, maxCommittedLines]
  )
  const idle = lines.length === 0 && provisional.length === 0

  const handleAccept = useCallback(
    (card: HydratedSuggestion) => {
      if (onAcceptSuggestion) {
        onAcceptSuggestion(card)
        return
      }
      void useLiveSuggestionStore.getState().acceptCard(card, () => undefined)
    },
    [onAcceptSuggestion]
  )

  return (
    <section
      data-testid="live-transcript-panel"
      className="@container flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-background-elevated"
      aria-label="Live transcript"
    >
      {collapsed ? null : (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {host ? createPortal(controls, host) : controls}
          <div
            className="flex h-[48px] min-w-0 shrink-0 flex-col justify-end overflow-x-hidden overflow-y-hidden break-words border-y-4 border-transparent px-3 text-[13px] leading-[20px] [&>*]:shrink-0"
            data-testid="live-transcript-body"
          >
            {tickerError ? (
              <p
                className="truncate text-xs leading-[20px] text-status-danger"
                title={tickerError}
                data-testid="live-transcript-error"
                role="alert"
              >
                {tickerError}
              </p>
            ) : null}
            {!tickerError && idle ? (
              <p
                className="flex my-auto items-center gap-2 text-xs text-text-secondary"
                data-testid={
                  enabled && transcriptionPhase === 'loading'
                    ? 'live-transcript-loading'
                    : undefined
                }
              >
                <Waveform size={16} aria-hidden />
                {!enabled
                  ? 'Start transcription to follow speech here.'
                  : transcriptionPhase === 'loading'
                    ? 'Getting ready (loading speech model)…'
                    : capturing
                      ? 'Waiting for speech…'
                      : 'Connecting to the microphone…'}
              </p>
            ) : null}
            {!idle ? (
              <>
                {lines.length > 0 ? (
                  <div
                    data-kind="committed"
                    data-testid="live-transcript-committed"
                    aria-label="Committed transcript"
                    className={
                      tickerError
                        ? 'truncate text-text-primary [&>p]:truncate'
                        : 'text-text-primary'
                    }
                  >
                    {lines.map((line, index) => (
                      <p key={`${index}:${line.slice(0, 24)}`}>{line}</p>
                    ))}
                  </div>
                ) : null}
                {!tickerError && provisional.length > 0 ? (
                  <p
                    data-kind="provisional"
                    data-testid="live-transcript-provisional"
                    aria-label="Provisional transcript"
                    aria-live="polite"
                    className="italic text-text-secondary"
                  >
                    {provisional}
                  </p>
                ) : null}
              </>
            ) : null}
          </div>
          {!slim && (
            <TranscriptSuggestions
              recentHost={recentHost}
              onAccept={handleAccept}
              mentionedTranslation={detectMentionedTranslation(`${committedText} ${provisional}`)}
              onAddToAgenda={onAddSuggestionToAgenda}
            />
          )}
        </div>
      )}
    </section>
  )
}

export function ScriptureSuggestionsPanel({
  onAcceptSuggestion,
  onAddSuggestionToAgenda,
  onShowTranscript
}: {
  onAcceptSuggestion: (card: HydratedSuggestion) => void
  onAddSuggestionToAgenda: (card: HydratedSuggestion) => void
  onShowTranscript: () => void
}): React.JSX.Element {
  const snapshot = useStabilizedTranscript()
  const enabled = useLiveSuggestionStore((s) => s.enabled)
  const { committedText, provisionalTail } = snapshot.display
  return (
    <div
      data-testid="scripture-suggestions-panel"
      className="flex h-full min-h-0 flex-col overflow-auto"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 px-2 py-1 text-xs text-text-secondary">
        <span>{enabled ? 'Following transcript' : 'Suggestions paused'}</span>
        <Button variant="ghost" size="xs" type="button" onClick={onShowTranscript}>
          Show transcript
        </Button>
      </div>
      <TranscriptSuggestions
        onAccept={onAcceptSuggestion}
        onAddToAgenda={onAddSuggestionToAgenda}
        mentionedTranslation={detectMentionedTranslation(`${committedText} ${provisionalTail}`)}
      />
    </div>
  )
}
