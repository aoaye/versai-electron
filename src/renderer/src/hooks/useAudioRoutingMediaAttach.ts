import { useEffect, useState, type RefObject } from 'react'
import { useSettingsStore } from '../stores'
import { getAudioRoutingEngine } from '../audio/audioRoutingEngine'

/**
 * When the routing engine is live, attach a media element to MAIN_L/MAIN_R.
 * Re-runs when the engine phase/generation changes or the media path key changes.
 */
export function useAudioRoutingMediaAttach(
  ref: RefObject<HTMLMediaElement | null> | null | undefined,
  mediaKey?: string
): void {
  const enabled = useSettingsStore((s) => {
    const p = s.audioRouting?.profiles.find((x) => x.id === s.audioRouting.activeProfileId)
    return !!p?.enabled
  })
  const [generation, setGeneration] = useState(0)
  const [phase, setPhase] = useState(getAudioRoutingEngine().getStatus().phase)

  useEffect(() => {
    return getAudioRoutingEngine().subscribe((status) => {
      setPhase(status.phase)
      setGeneration(getAudioRoutingEngine().getMediaGeneration())
    })
  }, [])

  useEffect(() => {
    if (!enabled || !ref || phase !== 'live') return
    const tryAttach = (): void => {
      const el = ref.current
      if (el) getAudioRoutingEngine().attachMediaElement(el)
    }
    tryAttach()
    const id = window.setInterval(tryAttach, 250)
    const timeout = window.setTimeout(() => window.clearInterval(id), 2000)
    return () => {
      window.clearInterval(id)
      window.clearTimeout(timeout)
    }
  }, [enabled, ref, phase, generation, mediaKey])
}
