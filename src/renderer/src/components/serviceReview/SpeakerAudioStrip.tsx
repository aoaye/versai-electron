import React, { useCallback, useEffect, useRef } from 'react'
import type { ClockMappingSegment } from '../../../../shared/serviceClockMapping'
import { resolveAudioSeekSeconds } from '../../../../shared/serviceClockMapping'
import type { SpeakerTurn } from '../../../../shared/speakerDiarization'
import { Button } from '../ui'

export interface SpeakerAudioStripProps {
  playbackUri: string | null
  selectedTurn: SpeakerTurn | null
  recordingOriginUs?: number | null
  recordingSampleRate?: number | null
  clockMappingSegments?: readonly ClockMappingSegment[]
}

/**
 * Play/pause + seek-to-selected-turn strip. Uses `<audio>` because the WAV
 * lives behind the `local-file://` protocol and browsers can decode it
 * without extra work. Honest empty state when no recording was retained.
 */
export function SpeakerAudioStrip({
  playbackUri,
  selectedTurn,
  recordingOriginUs,
  recordingSampleRate,
  clockMappingSegments
}: SpeakerAudioStripProps): React.ReactElement {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const lastSeekedKeyRef = useRef<string | null>(null)
  const pendingSeekSecondsRef = useRef<number | null>(null)

  const seekKey =
    selectedTurn && selectedTurn.startServiceUs != null
      ? `${playbackUri ?? ''}:${selectedTurn.id}:${selectedTurn.startServiceUs}:${recordingOriginUs ?? 0}`
      : null

  const targetSeconds = resolveAudioSeekSeconds({
    targetServiceUs: selectedTurn?.startServiceUs,
    serviceTimeOriginUs: recordingOriginUs,
    sampleRate: recordingSampleRate,
    clockMappingSegments
  })

  const applySeek = useCallback((): void => {
    if (!audioRef.current || targetSeconds == null) return
    try {
      audioRef.current.currentTime = targetSeconds
      lastSeekedKeyRef.current = seekKey
      pendingSeekSecondsRef.current = null
    } catch {
      // Wait for loadedmetadata when audio element is not yet ready.
      pendingSeekSecondsRef.current = targetSeconds
    }
  }, [seekKey, targetSeconds])

  useEffect(() => {
    if (!seekKey || targetSeconds == null || !audioRef.current) return
    if (lastSeekedKeyRef.current === seekKey) return
    pendingSeekSecondsRef.current = targetSeconds
    applySeek()
  }, [applySeek, seekKey, targetSeconds])

  if (!playbackUri) {
    return (
      <div
        className="rounded-sm border border-dashed border-border-subtle p-xs text-[10px] text-text-muted"
        data-testid="speaker-audio-strip-empty"
        role="note"
        aria-label="No retained audio for this service"
      >
        No retained audio for this service — playback disabled.
      </div>
    )
  }

  return (
    <div
      className="flex items-center gap-2xs rounded-sm border border-border-subtle p-xs"
      data-testid="speaker-audio-strip"
    >
      <audio
        ref={audioRef}
        src={playbackUri}
        controls
        preload="metadata"
        className="w-full"
        aria-label="Service playback"
        data-testid="speaker-audio-element"
        onLoadedMetadata={() => {
          if (pendingSeekSecondsRef.current == null || !audioRef.current) return
          try {
            audioRef.current.currentTime = pendingSeekSecondsRef.current
            lastSeekedKeyRef.current = seekKey
            pendingSeekSecondsRef.current = null
          } catch {
            // ignore
          }
        }}
      />
      {selectedTurn && selectedTurn.startServiceUs != null ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-5 shrink-0 px-2xs text-[9px]"
          aria-label="Seek to selected turn"
          data-testid="speaker-audio-seek"
          onClick={applySeek}
        >
          Seek
        </Button>
      ) : null}
    </div>
  )
}
