import React, { useEffect, useMemo, useRef, useState } from 'react'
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

import { useElementWidth } from '../../hooks/useElementWidth'
import { speakerLookup, speakerColourRuns, type TimelineSpeakerSegment } from './speakerTimeline'

export interface ServiceAudioPlayerProps {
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
export function ServiceAudioPlayer({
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
  const pendingSeekRef = useRef<number | null>(null)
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

  // Keep the playhead mounted across compact pane changes, but never leave
  // a recording playing without visible transport controls.
  useEffect(() => {
    const audio = audioRef.current
    if (hidden && audio && !audio.paused) audio.pause()
  }, [audioRef, hidden, playing])

  const [prevUri, setPrevUri] = useState(playbackUri)
  if (prevUri !== playbackUri) {
    setPrevUri(playbackUri)
    setPlaying(false)
    setCurrentTime(0)
    setDuration(0)
  }

  useEffect(() => {
    pendingSeekRef.current = null
  }, [playbackUri])

  useEffect(() => {
    if (seekSeconds == null || !playbackUri) return
    const el = audioRef.current
    if (!el) return
    const clamped = Math.max(0, Number.isFinite(seekSeconds) ? seekSeconds : 0)
    if (el.readyState < 1) {
      pendingSeekRef.current = clamped
      return
    }
    try {
      el.currentTime = clamped
      onTimeUpdate?.(clamped)
    } catch {
      pendingSeekRef.current = clamped
    }
  }, [audioRef, seekSeconds, seekRequestId, playbackUri, onTimeUpdate])

  if (!playbackUri) {
    return (
      <div
        className="flex shrink-0 items-center justify-center border-t border-border-subtle bg-background-secondary/40 px-md py-xs text-[11px] text-text-muted"
        data-testid="service-audio-player-empty"
      >
        No audio recording retained for this service.
      </div>
    )
  }

  const speed = SPEED_OPTIONS[speedIndex] ?? 1
  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0

  const togglePlay = (): void => {
    const el = audioRef.current
    if (!el) return
    if (el.paused) {
      void el.play().catch(() => setPlaying(false))
    } else {
      el.pause()
    }
  }

  const skip = (deltaSec: number): void => {
    const el = audioRef.current
    if (!el) return
    const next = Math.max(
      0,
      Math.min(duration || Number.MAX_SAFE_INTEGER, el.currentTime + deltaSec)
    )
    el.currentTime = next
    setCurrentTime(next)
    onTimeUpdate?.(next)
  }

  const cycleSpeed = (): void => {
    const nextIdx = (speedIndex + 1) % SPEED_OPTIONS.length
    setSpeedIndex(nextIdx)
    if (audioRef.current) audioRef.current.playbackRate = SPEED_OPTIONS[nextIdx] ?? 1
  }

  const handleScrub = (event: React.ChangeEvent<HTMLInputElement>): void => {
    const next = Number(event.target.value)
    if (!Number.isFinite(next)) return
    if (audioRef.current) audioRef.current.currentTime = next
    setCurrentTime(next)
    onTimeUpdate?.(next)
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
  const currentLabel = speakerAt(currentTime)

  return (
    <div
      className="flex shrink-0 flex-col gap-1.5 border-t border-border-subtle bg-background-elevated/95 px-md py-xs"
      data-testid="service-audio-player"
    >
      <audio
        ref={audioRef}
        src={playbackUri}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration
          if (Number.isFinite(d)) setDuration(d)
          e.currentTarget.playbackRate = speed
          e.currentTarget.volume = volume
          e.currentTarget.muted = muted
          if (pendingSeekRef.current != null) {
            const target = Math.max(
              0,
              Math.min(Number.isFinite(d) ? d : pendingSeekRef.current, pendingSeekRef.current)
            )
            pendingSeekRef.current = null
            try {
              e.currentTarget.currentTime = target
              setCurrentTime(target)
              onTimeUpdate?.(target)
            } catch {
              // ignore
            }
          }
        }}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime
          setCurrentTime(t)
          onTimeUpdate?.(t)
        }}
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
        </div>
        {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native range scrubber */}
        <input
          type="range"
          min={0}
          max={duration > 0 ? duration : 1}
          step={0.1}
          value={Math.min(currentTime, duration > 0 ? duration : 1)}
          aria-label="Audio timeline"
          aria-valuetext={[formatElapsedMs(currentTime * 1000), currentLabel]
            .filter(Boolean)
            .join(' · ')}
          onPointerMove={(event) => {
            const slider = event.currentTarget
            const rect = slider.getBoundingClientRect()
            const seconds = (duration * (event.clientX - rect.left)) / rect.width
            const label = speakerAt(seconds)
            if (slider.title !== label) slider.title = label
          }}
          onPointerLeave={(event) => event.currentTarget.removeAttribute('title')}
          onChange={handleScrub}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>

      {/* Transport controls */}
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-label="Skip back 10 seconds"
            title="Back 10s"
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
            onClick={() => skip(10)}
          >
            <ArrowClockwise size={14} />
          </Button>
          <span className="ml-2 font-mono text-[11px] tabular-nums text-text-secondary">
            {formatElapsedMs(currentTime * 1000, { padMinutes: true })}
            <span className="mx-1 text-text-muted">/</span>
            {formatElapsedMs(duration * 1000, { padMinutes: true })}
          </span>
        </div>

        <div className="flex items-center gap-2">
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
