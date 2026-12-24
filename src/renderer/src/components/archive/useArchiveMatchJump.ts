import { useEffect, useRef, useState, type RefObject } from 'react'
import type { ArchiveContextMatch } from '../../../../shared/serviceArchive/contextMatches'
import type { ReviewClock } from '../../../../shared/serviceReview/dualClock'
import { formatElapsedMs } from '../../../../shared/timeFormat'
import { useArchiveStore } from '../../stores/archiveStore'
import { useToast } from '../ui'

interface JumpOptions {
  matches: ReadonlyMap<string, readonly ArchiveContextMatch[]>
  detailReady: boolean
  trimPreview: boolean
  playerRef: RefObject<HTMLAudioElement | null>
  reviewClock: ReviewClock
  seekToServiceUs: (time: number) => void
}

export function useArchiveMatchJump({
  matches,
  detailReady,
  trimPreview,
  playerRef,
  reviewClock,
  seekToServiceUs
}: JumpOptions): (match?: ArchiveContextMatch) => void {
  const { toast } = useToast()
  const selectedServiceRunId = useArchiveStore((s) => s.selectedServiceRunId)
  const pendingMatch = useRef<ArchiveContextMatch | null>(null)
  const [matchRequest, setMatchRequest] = useState(0)

  // Wait for this run's detail and file metadata. The player normally clamps
  // seeks to the trim, which would misidentify evidence outside the recording.
  useEffect(() => {
    const match = pendingMatch.current
    if (!match) return
    const { serviceRunId, startServiceUs } = match
    if (
      serviceRunId !== selectedServiceRunId ||
      startServiceUs == null ||
      !matches.get(serviceRunId)?.includes(match)
    ) {
      pendingMatch.current = null
      return
    }
    if (!detailReady) return
    const audio = playerRef.current
    const unavailable = (): void => {
      pendingMatch.current = null
      toast('This recording is unavailable.', 'warning')
    }
    if (!audio || audio.error) return unavailable()
    if (trimPreview || !reviewClock.resolve(startServiceUs).inWindow) {
      pendingMatch.current = null
      toast(
        trimPreview
          ? 'Finish trimming before jumping to a match.'
          : 'This match is outside the selected range.',
        'warning'
      )
      return
    }
    const jump = (): void => {
      if (
        pendingMatch.current !== match ||
        useArchiveStore.getState().selectedServiceRunId !== serviceRunId
      )
        return
      pendingMatch.current = null
      const origin = reviewClock.toServiceUs(0)
      const target = [startServiceUs, ...(match.laterServiceUs ?? [])].find(
        (us) =>
          us >= origin &&
          reviewClock.resolve(us).inWindow &&
          reviewClock.toSeconds(us) < audio.duration
      )
      if (!Number.isFinite(audio.duration) || target == null) {
        toast('This match is outside the recording.', 'warning')
        return
      }
      if (target !== startServiceUs)
        toast(
          `Recording started later. Jumped to the repeat at ${formatElapsedMs(target / 1000)}.`,
          'info'
        )
      seekToServiceUs(target)
    }
    if (Number.isFinite(audio.duration) || audio.readyState > 0) {
      jump()
      return
    }
    audio.addEventListener('loadedmetadata', jump)
    audio.addEventListener('error', unavailable)
    return () => {
      audio.removeEventListener('loadedmetadata', jump)
      audio.removeEventListener('error', unavailable)
    }
  }, [
    matchRequest,
    matches,
    selectedServiceRunId,
    detailReady,
    playerRef,
    trimPreview,
    reviewClock,
    seekToServiceUs,
    toast
  ])

  return (match) => {
    pendingMatch.current = match ?? null
    setMatchRequest((n) => n + 1)
  }
}
