import { useLiveLabels } from '../../liveLabels'
import {
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  SpeakerSimpleHigh,
  SpeakerSimpleSlash
} from '@phosphor-icons/react'
import type { MediaPlaybackState } from '../../stores/mediaStore'
import { formatDurationSeconds } from '../../../../shared/timeFormat'
import { Button } from '../ui'

export function GoLiveButton({
  onClick,
  ready = true
}: {
  onClick: () => void
  ready?: boolean
}): React.JSX.Element {
  const labels = useLiveLabels()
  return (
    <Button
      type="button"
      size="sm"
      variant={ready ? 'primary' : 'secondary'}
      onClick={onClick}
      className="h-[30px] shrink-0 gap-1.5 px-2.5 text-xs font-semibold"
    >
      <Play size={14} weight="fill" aria-hidden />
      {labels.goLive}
    </Button>
  )
}

interface TransportProps {
  playback: MediaPlaybackState
  onPlayPause: () => void
  onMute: () => void
  onLoop: () => void
  onSeek: (seconds: number) => void
  compact?: boolean
  sameMediaIsLive?: boolean
}

export function MediaTransport({
  playback,
  onPlayPause,
  onMute,
  onLoop,
  onSeek,
  compact = false,
  sameMediaIsLive = false
}: TransportProps): React.JSX.Element {
  const { isMuted, isPlaying, isLooping, currentTime, duration } = playback
  const playLabel = isPlaying ? 'Pause' : 'Play'
  const muteLabel = (isMuted ? 'Unmute' : 'Mute') + (sameMediaIsLive ? ' Live' : '')
  const loopLabel = isLooping ? 'Disable Loop' : 'Enable Loop'
  const iconClass = compact
    ? 'size-6 shrink-0 p-0 text-white hover:bg-white/15 hover:text-white'
    : 'size-8 p-0 text-text-secondary'
  const play = (
    <Button
      type="button"
      variant={compact ? 'ghost' : 'primary'}
      size="sm"
      onClick={onPlayPause}
      title={playLabel}
      aria-label={playLabel}
      className={compact ? iconClass : 'size-8 rounded-full p-0'}
    >
      {isPlaying ? <Pause weight="fill" /> : <Play weight="fill" />}
    </Button>
  )
  const timeline = (
    <div className="flex min-w-0 flex-1 items-center gap-1 text-[11px] tabular-nums">
      <span className={compact ? 'hidden @[180px]/monitor:inline' : undefined}>
        {formatDurationSeconds(currentTime)}
      </span>
      {/* eslint-disable-next-line no-restricted-syntax -- native range keeps keyboard and pointer scrubbing */}
      <input
        type="range"
        min={0}
        step={0.1}
        max={duration || 100}
        value={currentTime}
        aria-label={compact || sameMediaIsLive ? 'Seek live media' : 'Seek preview media'}
        aria-valuetext={formatDurationSeconds(currentTime)}
        onChange={(event) => onSeek(event.currentTarget.valueAsNumber)}
        title={formatDurationSeconds(currentTime) + ' / ' + formatDurationSeconds(duration)}
        className="min-w-0 flex-1 cursor-pointer accent-action-primary"
      />
      {!compact && <span>{formatDurationSeconds(duration)}</span>}
    </div>
  )
  return (
    <div
      data-testid={compact ? undefined : 'media-preview-transport'}
      className={
        compact
          ? 'absolute inset-x-1 bottom-1 z-30 rounded bg-black/85 p-1 text-white opacity-0 transition-opacity group-hover/monitor:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100'
          : 'flex shrink-0 flex-col gap-1 text-text-secondary'
      }
      role="group"
      aria-label={compact || sameMediaIsLive ? 'Live media controls' : 'Preview media controls'}
      onClick={(event) => event.stopPropagation()}
    >
      {!compact && timeline}
      <div
        className={compact ? 'flex items-center gap-0.5' : 'flex items-center justify-center gap-2'}
      >
        {compact && play}
        {compact && timeline}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          title={loopLabel}
          aria-label={loopLabel}
          aria-pressed={isLooping}
          onClick={onLoop}
          className={iconClass + ' aria-pressed:bg-action-primary aria-pressed:text-white'}
        >
          <Repeat weight="bold" />
        </Button>
        {!compact && (
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              title="Skip back 10s"
              aria-label="Skip back 10s"
              className={iconClass}
              onClick={() => onSeek(Math.max(0, currentTime - 10))}
            >
              <SkipBack weight="fill" />
            </Button>
            {play}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              title="Skip forward 10s"
              aria-label="Skip forward 10s"
              className={iconClass}
              onClick={() => onSeek(Math.min(duration || Infinity, currentTime + 10))}
            >
              <SkipForward weight="fill" />
            </Button>
          </>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          title={muteLabel}
          aria-label={muteLabel}
          onClick={onMute}
          className={iconClass}
        >
          {isMuted ? <SpeakerSimpleSlash weight="bold" /> : <SpeakerSimpleHigh weight="bold" />}
        </Button>
      </div>
      {sameMediaIsLive && (
        <p className="text-center text-[11px]">Controls affect Live. Preview is muted.</p>
      )}
    </div>
  )
}
