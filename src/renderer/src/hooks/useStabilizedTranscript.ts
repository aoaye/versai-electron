import { useEffect, useState } from 'react'
import {
  emptyStabilizedSnapshot,
  type StabilizedTranscriptSnapshot
} from '../../../shared/transcriptStabilization'

/** Seeds from getStabilized, then follows transcription:stabilized. Unmount does not stop ASR. */
export function useStabilizedTranscript(): StabilizedTranscriptSnapshot {
  const [snapshot, setSnapshot] = useState<StabilizedTranscriptSnapshot>(() =>
    emptyStabilizedSnapshot()
  )

  useEffect(() => {
    const api = window.api?.transcription
    if (!api) return
    let cancelled = false
    let receivedLive = false
    const unsubscribe = api.onStabilized((next) => {
      receivedLive = true
      setSnapshot(next)
    })
    void api.getStabilized().then((result) => {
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
