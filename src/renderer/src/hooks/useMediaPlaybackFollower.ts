import { followClip, type Clip } from '../../../shared/clip'
import { useEffect, useRef, type RefObject } from 'react'

export interface MediaPlaybackState {
  isPlaying: boolean
  currentTime: number
  isMuted?: boolean
  isLooping?: boolean
  clip?: Clip
  seekEpoch?: number
}

export function useMediaPlaybackFollower(
  ref: RefObject<HTMLVideoElement | HTMLAudioElement | null>,
  playback: MediaPlaybackState | undefined,
  options?: { driftThresholdSec?: number; enabled?: boolean; muteProgramAudio?: boolean }
): void {
  const driftThresholdSec = options?.driftThresholdSec ?? 0.5
  const enabled = options?.enabled ?? true
  const muteProgramAudio = options?.muteProgramAudio ?? false

  const lastClock = useRef<{ element: HTMLMediaElement; time: number; epoch?: number } | null>(null)

  const control = useRef<{
    el: HTMLMediaElement
    clip: Clip
    loop: boolean
    stop: () => void
  } | null>(null)
  useEffect(
    () => () => {
      control.current?.stop()
      control.current = null
    },
    []
  )
  useEffect(() => {
    const old = control.current
    const el = ref.current
    const clip = playback?.clip
    const loop = !!playback?.isLooping
    if (
      old &&
      (old.el !== el ||
        !enabled ||
        !clip ||
        old.loop !== loop ||
        JSON.stringify(old.clip) !== JSON.stringify(clip))
    ) {
      old.stop()
      old.el.volume = 1
      control.current = null
    }
    if (el && enabled && clip && !control.current)
      control.current = { el, clip, loop, stop: followClip(el, clip, loop) }
  })
  useEffect(() => {
    if (!enabled || !playback) return
    const el = ref.current
    if (!el) return

    if (muteProgramAudio || playback.isMuted !== undefined) {
      el.muted = Boolean(muteProgramAudio || playback.isMuted)
    }
    if (playback.isLooping !== undefined) {
      el.loop = !playback.clip && playback.isLooping
    }

    // Timer, slide and routing payloads can repeat the last sampled media clock.
    // Seeking to that stale value every time makes independent live video stutter.
    const last = lastClock.current
    const force = !last || last.element !== el || playback.seekEpoch !== last.epoch
    const moved = last?.time !== playback.currentTime
    try {
      if (force || (moved && Math.abs(el.currentTime - playback.currentTime) > driftThresholdSec)) {
        el.currentTime = playback.currentTime
      }
      lastClock.current = { element: el, time: playback.currentTime, epoch: playback.seekEpoch }
    } catch {
      // ignore seek errors during load
    }

    if (playback.isPlaying && el.paused && (!el.ended || force || moved)) {
      void el.play().catch(() => {})
    } else if (!playback.isPlaying && !el.paused) {
      el.pause()
    }
  }, [ref, playback, driftThresholdSec, enabled, muteProgramAudio])
}
