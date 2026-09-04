import React, { useEffect, useRef } from 'react'
import type { SpeakerTurn } from '../../../../shared/speakerDiarization'
import { Button } from '../ui'

export interface SpeakerAudioStripProps {
  playbackUri: string | null
  selectedTurn: SpeakerTurn | null
}

function usToSeconds(us: number): number {
  return us / 1_000_000
}

/**
 * Play/pause + seek-to-selected-turn strip. Uses `<audio>` because the WAV
 * lives behind the `local-file://` protocol and browsers can decode it
 * without extra work. Honest empty state when no recording was retained.
 */
export function SpeakerAudioStrip({
  playbackUri,
  selectedTurn
}: SpeakerAudioStripProps): React.ReactElement {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const lastSeekedTurnRef = useRef<string | null>(null)

  useEffect(() => {
    if (!selectedTurn || !audioRef.current) return
    if (selectedTurn.startServiceUs == null) return
    if (lastSeekedTurnRef.current === selectedTurn.id) return
    try {
      audioRef.current.currentTime = usToSeconds(selectedTurn.startServiceUs)
      lastSeekedTurnRef.current = selectedTurn.id
    } catch {
      // some browsers throw for a not-yet-loaded audio element
    }
  }, [selectedTurn])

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
      />
      {selectedTurn && selectedTurn.startServiceUs != null ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-5 shrink-0 px-2xs text-[9px]"
          aria-label="Seek to selected turn"
          data-testid="speaker-audio-seek"
          onClick={() => {
            if (!audioRef.current) return
            if (selectedTurn.startServiceUs == null) return
            audioRef.current.currentTime = usToSeconds(selectedTurn.startServiceUs)
            lastSeekedTurnRef.current = selectedTurn.id
          }}
        >
          Seek
        </Button>
      ) : null}
    </div>
  )
}
