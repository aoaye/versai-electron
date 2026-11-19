import { useEffect, type RefObject } from 'react'

export interface MediaPlaybackState {
  isPlaying: boolean
  currentTime: number
  isMuted?: boolean
  isLooping?: boolean
}

export function useMediaPlaybackFollower(
  ref: RefObject<HTMLVideoElement | HTMLAudioElement | null>,
  playback: MediaPlaybackState | undefined,
  options?: { driftThresholdSec?: number; enabled?: boolean; muteProgramAudio?: boolean }
): void {
  const driftThresholdSec = options?.driftThresholdSec ?? 0.5
  const enabled = options?.enabled ?? true
  const muteProgramAudio = options?.muteProgramAudio ?? false

  useEffect(() => {
    if (!enabled || !playback) return
    const el = ref.current
    if (!el) return

    if (muteProgramAudio || playback.isMuted !== undefined) {
      el.muted = Boolean(muteProgramAudio || playback.isMuted)
    }
    if (playback.isLooping !== undefined) {
      el.loop = playback.isLooping
    }

    try {
      if (Math.abs(el.currentTime - playback.currentTime) > driftThresholdSec) {
        el.currentTime = playback.currentTime
      }
    } catch {
      // ignore seek errors during load
    }

    if (playback.isPlaying && el.paused) {
      void el.play().catch(() => {})
    } else if (!playback.isPlaying && !el.paused) {
      el.pause()
    }
  }, [ref, playback, driftThresholdSec, enabled, muteProgramAudio])
}
