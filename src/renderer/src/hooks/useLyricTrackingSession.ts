import { useEffect, useState } from 'react'
import {
  emptyLyricTrackingSessionSnapshot,
  type LyricTrackingSessionSnapshot
} from '../../../shared/lyricTracking/coordinator'

/** Read-only subscription to the main-process lyric tracking coordinator (VRS-167). */
export function useLyricTrackingSession(): LyricTrackingSessionSnapshot {
  const [snapshot, setSnapshot] = useState<LyricTrackingSessionSnapshot>(() =>
    emptyLyricTrackingSessionSnapshot(Date.now())
  )

  useEffect(() => {
    const api = window.api?.lyricTracking
    if (!api) return
    let cancelled = false
    let receivedLive = false
    const unsubscribe = api.onSnapshot((next) => {
      receivedLive = true
      setSnapshot(next)
    })
    void api.getSnapshot().then((result) => {
      if (cancelled || receivedLive) return
      if (result.success && result.data) {
        setSnapshot(result.data)
      }
    })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [])

  return snapshot
}
