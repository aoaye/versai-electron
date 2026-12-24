import React, { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  Pause,
  Play,
  SpeakerHigh,
  SpeakerSlash
} from '@phosphor-icons/react'
import { Button } from '../ui'
import { formatElapsedMs } from '../../../../shared/timeFormat'

import type { ReviewClock } from '../../../../shared/serviceReview/dualClock'
import { ServiceTrimControls } from './ServiceTrimControls'
import { useElementWidth } from '../../hooks/useElementWidth'
import { speakerLookup, speakerColourRuns, type TimelineSpeakerSegment } from './speakerTimeline'

interface Trim {
  startMs: number | null
  endMs: number | null
}

export interface ServiceAudioPlayerProps {
  clock?: ReviewClock
  trimStartMs?: number | null
  trimEndMs?: number | null
  onPreviewChange?: (active: boolean) => void
  onTrim?: (trim: Trim) => Promise<boolean>
  playerRef?: React.RefObject<HTMLAudioElement | null>
  hidden?: boolean
  playbackUri: string | null
  seekSeconds: number | null
  seekRequestId: number
  onTimeUpdate?: (seconds: number) => void
  /** Optional color-coded speaker timeline segments (recording seconds). */
  speakerSegments?: readonly TimelineSpeakerSegment[]
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 2] as const

/**
 * Single pinned custom audio player for Service Review (VRS-423).
 * Replaces all 3 legacy native `<audio controls>` elements.
 */
export function ServiceAudioPlayer(props: ServiceAudioPlayerProps): React.ReactElement {
  return <RecordingPlayer key={props.playbackUri} {...props} />
}

function RecordingPlayer({
  clock,
  trimStartMs = null,
  trimEndMs = null,
  onPreviewChange,
  onTrim,
  playerRef,
  hidden,
  playbackUri,
  seekSeconds,
  seekRequestId,
  onTimeUpdate,
  speakerSegments
}: ServiceAudioPlayerProps): React.ReactElement {
  const localRef = useRef<HTMLAudioElement | null>(null)
  const audioRef = playerRef ?? localRef
  const [draft, setDraft] = useState<Trim | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const restore = useRef(false)
  const editing = draft !== null
  React.useLayoutEffect(() => {
    if (editing) restore.current = true
    else if (restore.current) {
      if (
        document.activeElement === document.body ||
        trigger.current?.parentElement
          ?.closest('[data-testid="service-audio-player"]')
          ?.contains(document.activeElement)
      )
        trigger.current?.focus()
      restore.current = false
    }
  }, [editing])
  useEffect(() => {
    onPreviewChange?.(editing)
    return () => onPreviewChange?.(false)
  }, [editing, onPreviewChange])
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const track = useRef<HTMLDivElement>(null)
  const width = useElementWidth(track, playbackUri)
  const speakerAt = useMemo(() => speakerLookup(speakerSegments ?? []), [speakerSegments])
  const bars = useMemo(
    () => speakerColourRuns(speakerSegments ?? [], duration, width),
    [speakerSegments, duration, width]
  )
  const colourLayers = useMemo(
    () =>
      bars.map((seg, idx) => (
        <div
          key={idx}
          title={seg.label}
          className="absolute top-0 h-full opacity-55"
          style={{
            left: `${(seg.startSeconds / duration) * 100}%`,
            width: `${((seg.endSeconds - seg.startSeconds) / duration) * 100}%`,
            backgroundColor: seg.color
          }}
        />
      )),
    [bars, duration]
  )
  const [speedIndex, setSpeedIndex] = useState(0)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)

  useEffect(() => {
    const el = audioRef.current
    return () => {
      if (el && !el.paused) el.pause()
    }
  }, [audioRef])

  // Keep the playhead mounted across compact pane changes, but never leave
  // a recording playing without visible transport controls.
  useEffect(() => {
    const audio = audioRef.current
    if (hidden && audio && !audio.paused) audio.pause()
  }, [audioRef, hidden, playing])

  const { startMs, endMs } = draft ?? { startMs: trimStartMs, endMs: trimEndMs }
  const serviceUs = (seconds: number): number =>
    clock?.toServiceUs(seconds) ?? Math.round(seconds * 1_000_000)
  const recordingSeconds = (ms: number): number =>
    Math.min(duration, Math.max(0, clock?.toSeconds(ms * 1000) ?? ms / 1000))
  const start = startMs == null ? 0 : recordingSeconds(startMs)
  const end = endMs == null ? duration : recordingSeconds(endMs)
  const valid = start < end && (startMs ?? 0) < (endMs ?? Infinity)
  const clamp = (seconds: number): number =>
    Math.max(start, Math.min(end, Number.isFinite(seconds) ? seconds : start))

  // All transport paths use recording seconds, including transcript jumps
  // received before metadata and direct seeks through the shared audio ref.
  const syncPosition = (el: HTMLAudioElement, seconds: number): void => {
    if (!duration) return
    const next = clamp(seconds)
    if ((!valid || next >= end) && !el.paused) el.pause()
    // Audio clocks round to microseconds. Avoid re-seeking a rounded boundary.
    if (Math.abs(el.currentTime - next) > 0.000001) el.currentTime = next
    setCurrentTime(next)
    onTimeUpdate?.(next)
  }

  const requestSeek = useEffectEvent(() => {
    const el = audioRef.current
    if (el && seekSeconds != null) syncPosition(el, seekSeconds)
  })
  useEffect(() => {
    if (duration) requestSeek()
  }, [duration, seekSeconds, seekRequestId])

  const enforceBounds = useEffectEvent(() => {
    const el = audioRef.current
    if (el && (el.currentTime <= start || el.currentTime >= end)) {
      syncPosition(el, el.currentTime)
    }
  })
  useEffect(() => {
    if (duration) enforceBounds()
  }, [duration, start, end])

  // Native timeupdate can be hundreds of milliseconds apart at 2×.
  const speed = SPEED_OPTIONS[speedIndex] ?? 1
  useEffect(() => {
    const el = audioRef.current
    if (!playing || !el || end >= duration || !valid) return
    let timer: ReturnType<typeof setTimeout>
    const check = (): void => {
      if (el.paused) return
      const remaining = end - el.currentTime
      if (remaining <= 0) enforceBounds()
      else timer = setTimeout(check, Math.max(10, (remaining * 1000) / speed))
    }
    check()
    return () => clearTimeout(timer)
  }, [audioRef, playing, end, duration, currentTime, speed, valid])

  const [resetState, setResetState] = useState<'ready' | 'busy' | 'failed'>('ready')
  const [failed, setFailed] = useState(false)
  const reset = onTrim && (trimStartMs != null || trimEndMs != null) && (!duration || failed) && (
    <>
      <Button
        size="xs"
        variant="secondary"
        aria-disabled={resetState === 'busy'}
        onClick={async (event) => {
          if (resetState === 'busy') return
          event.currentTarget.parentElement?.focus()
          setResetState('busy')
          try {
            const saved = await onTrim({ startMs: null, endMs: null })
            setResetState(saved ? 'ready' : 'failed')
          } catch {
            setResetState('failed')
          }
        }}
      >
        Reset trim
      </Button>
      {resetState === 'failed' && <span role="alert">Could not reset trim. Try again.</span>}
    </>
  )
  if (!playbackUri || failed) {
    return (
      <div
        className="flex shrink-0 items-center justify-center border-t border-border-subtle bg-background-secondary/40 px-md py-xs text-[11px] text-text-muted"
        tabIndex={-1}
        data-testid="service-audio-player-empty"
      >
        {failed
          ? 'Could not load this recording.'
          : 'No audio recording retained for this service.'}
        {reset}
      </div>
    )
  }

  const position = clamp(currentTime)
  const time = clock?.resolve(serviceUs(position))
  const relativeMs = (seconds: number): number =>
    Math.max(0, serviceUs(seconds) / 1000 - (startMs ?? 0))
  const elapsed = !draft && time ? time.relativeMs : relativeMs(position)
  const progress = duration > 0 ? Math.min(100, (position / duration) * 100) : 0

  const togglePlay = (): void => {
    const el = audioRef.current
    if (!el) return
    if (el.paused) {
      if (el.currentTime < start || el.currentTime >= end) syncPosition(el, start)
      void el.play().catch(() => setPlaying(false))
    } else {
      el.pause()
    }
  }

  const skip = (deltaSec: number): void => {
    const el = audioRef.current
    if (!el) return
    syncPosition(el, el.currentTime + deltaSec)
  }

  const moveHandle = (edge: 'start' | 'end', seconds: number): void => {
    if (!draft) return
    const ms = Math.round(serviceUs(seconds) / 1000)
    if (edge === 'start') {
      setDraft({ ...draft, startMs: seconds <= 0 ? null : ms })
    } else {
      setDraft({
        ...draft,
        endMs: Math.round(seconds * 1000) >= Math.round(duration * 1000) ? null : ms
      })
    }
  }

  const cycleSpeed = (): void => {
    const nextIdx = (speedIndex + 1) % SPEED_OPTIONS.length
    setSpeedIndex(nextIdx)
    if (audioRef.current) audioRef.current.playbackRate = SPEED_OPTIONS[nextIdx] ?? 1
  }

  const toggleMute = (): void => {
    const next = !muted
    setMuted(next)
    if (audioRef.current) audioRef.current.muted = next
  }

  const handleVolume = (event: React.ChangeEvent<HTMLInputElement>): void => {
    const next = Number(event.target.value)
    setVolume(next)
    if (audioRef.current) {
      audioRef.current.volume = next
      audioRef.current.muted = next === 0
    }
    setMuted(next === 0)
  }

  const showSpeakerBar = bars.length > 0
  const currentLabel = speakerAt(position)

  return (
    <div
      className="flex shrink-0 flex-col gap-1.5 border-t border-border-subtle bg-background-elevated/95 px-md py-xs"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (
          event.key === 'Escape' &&
          draft &&
          !event.currentTarget.querySelector('fieldset:disabled')
        ) {
          event.preventDefault()
          setDraft(null)
        }
      }}
      data-testid="service-audio-player"
    >
      {reset}
      <audio
        onError={() => {
          setDraft(null)
          setFailed(true)
        }}
        ref={audioRef}
        src={playbackUri}
        preload="metadata"
        onPlay={(event) => {
          const el = event.currentTarget
          if (!valid || hidden) {
            el.pause()
            return
          }
          if (el.currentTime < start || el.currentTime >= end) syncPosition(el, start)
          setPlaying(true)
        }}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration
          if (Number.isFinite(d)) setDuration(d)
          e.currentTarget.playbackRate = speed
          e.currentTarget.volume = volume
          e.currentTarget.muted = muted
        }}
        onSeeking={(e) => syncPosition(e.currentTarget, e.currentTarget.currentTime)}
        onTimeUpdate={(e) => syncPosition(e.currentTarget, e.currentTarget.currentTime)}
      />

      {/* Custom scrubbable timeline */}
      <div
        ref={track}
        className="relative flex h-4 items-center rounded focus-within:ring-2 focus-within:ring-action-primary"
      >
        <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-background-secondary">
          {showSpeakerBar ? (
            colourLayers
          ) : (
            <div
              className="absolute left-0 top-0 h-full bg-action-primary transition-[width] duration-75"
              style={{ width: `${progress}%` }}
            />
          )}
          {showSpeakerBar && (
            <div
              className="absolute left-0 top-0 h-full bg-action-primary/80"
              style={{ width: `${progress}%`, height: '2px', top: 'auto', bottom: 0 }}
            />
          )}
          {duration > 0 && (draft || startMs != null || endMs != null) && (
            <>
              <div
                className="absolute inset-y-0 left-0 border-r border-text-primary bg-background-primary/80"
                style={{ width: `${(100 * start) / duration}%` }}
              />
              <div
                className="absolute inset-y-0 right-0 border-l border-text-primary bg-background-primary/80"
                style={{ width: `${(100 * (duration - end)) / duration}%` }}
              />
            </>
          )}
        </div>
        {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native range scrubber */}
        <input
          type="range"
          min={0}
          max={duration > 0 ? duration : 1}
          step={0.1}
          value={position}
          disabled={!valid}
          aria-label="Audio timeline"
          aria-valuetext={[formatElapsedMs(elapsed), currentLabel].filter(Boolean).join(' · ')}
          onPointerMove={(event) => {
            const slider = event.currentTarget
            const rect = slider.getBoundingClientRect()
            const seconds = (duration * (event.clientX - rect.left)) / rect.width
            const label = speakerAt(seconds)
            if (slider.title !== label) slider.title = label
          }}
          onPointerLeave={(event) => event.currentTarget.removeAttribute('title')}
          onChange={(event) => {
            if (audioRef.current) syncPosition(audioRef.current, event.currentTarget.valueAsNumber)
          }}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>

      {draft && onTrim && (
        <ServiceTrimControls
          duration={duration}
          start={start}
          end={end}
          valid={valid}
          onMove={moveHandle}
          onReset={() => setDraft({ startMs: null, endMs: null })}
          onCancel={() => setDraft(null)}
          onApply={async () => {
            const saved = await onTrim(draft)
            if (saved) setDraft(null)
            return saved
          }}
        />
      )}

      {/* Transport controls */}
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <div className="flex flex-wrap items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-label="Skip back 10 seconds"
            title="Back 10s"
            disabled={!valid}
            onClick={() => skip(-10)}
          >
            <ArrowCounterClockwise size={14} />
          </Button>
          <Button
            type="button"
            variant="primary"
            size="xs"
            aria-label={playing ? 'Pause' : 'Play'}
            data-testid="service-audio-play-toggle"
            disabled={!valid}
            onClick={togglePlay}
            className="h-7 w-7 rounded-full p-0"
          >
            {playing ? <Pause size={13} weight="fill" /> : <Play size={13} weight="fill" />}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-label="Skip forward 10 seconds"
            title="Forward 10s"
            disabled={!valid}
            onClick={() => skip(10)}
          >
            <ArrowClockwise size={14} />
          </Button>
          <span className="ml-2 font-mono text-[11px] tabular-nums text-text-secondary">
            {formatElapsedMs(elapsed, { padMinutes: true })}
            <span className="mx-1 text-text-muted">/</span>
            {formatElapsedMs(relativeMs(end), { padMinutes: true })}
          </span>
          {time && (
            <span className="ml-2 font-mono text-[11px] tabular-nums text-text-secondary">
              {time.source} {time.absolute}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onTrim && !draft && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              ref={trigger}
              disabled={!duration}
              onClick={() => {
                audioRef.current?.pause()
                setDraft({ startMs, endMs })
              }}
            >
              {startMs != null || endMs != null ? 'Edit trim' : 'Trim'}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={cycleSpeed}
            title="Playback speed"
            data-testid="service-audio-speed"
            className="min-w-[38px] font-mono text-[11px] font-semibold"
          >
            {speed}×
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-label={muted ? 'Unmute' : 'Mute'}
            onClick={toggleMute}
          >
            {muted || volume === 0 ? <SpeakerSlash size={14} /> : <SpeakerHigh size={14} />}
          </Button>
          {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native volume range slider */}
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            aria-label="Volume"
            onChange={handleVolume}
            className="h-1 w-16 cursor-pointer accent-action-primary"
          />
        </div>
      </div>
    </div>
  )
}
