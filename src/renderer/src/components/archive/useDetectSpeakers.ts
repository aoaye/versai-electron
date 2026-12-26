import { useEffect, useState } from 'react'
import { useArchiveStore } from '../../stores/archiveStore'
import { useSpeakerPackStore } from '../../stores/speakerPackStore'
import { useToast } from '../ui'

const skipMessages: Record<string, string> = {
  'speaker-pack-missing':
    'Built-in speaker detection files are missing or damaged. Reinstall VersAI to restore them.',
  'speaker-detection-disabled': 'Turn on speaker detection in Settings.',
  'service-in-progress': 'Wait for the service to end before detecting speakers.',
  'no-finalized-recording': 'Speaker detection requires a saved recording.',
  'already-running': 'Speaker detection is already running. Check back shortly.'
}

export function useDetectSpeakers(
  runId: string | null,
  scheduled: boolean,
  reloadDetail: () => void
): { detect: () => Promise<void>; pending: string | null } {
  const { toast } = useToast()
  const [pending, setPending] = useState<string | null>(null)

  // Automatic detection can already be in progress when the archive opens.
  // Wait for each response before scheduling the next check.
  useEffect(() => {
    if (!scheduled || !runId) return
    const target = runId
    let disposed = false
    let timer: ReturnType<typeof setTimeout>
    async function check(): Promise<void> {
      try {
        const result = await window.api.speakerDiarization.getCurrent(target)
        if (disposed || useArchiveStore.getState().selectedServiceRunId !== target) return
        if (result.success && result.data?.status !== 'RUNNING') {
          reloadDetail()
          return
        }
      } catch {
        // A temporary IPC failure is not a terminal detection result.
      }
      if (!disposed) timer = setTimeout(check, 2000)
    }
    timer = setTimeout(check, 2000)
    return () => {
      disposed = true
      clearTimeout(timer)
    }
  }, [scheduled, runId, reloadDetail])

  async function detect(): Promise<void> {
    if (!runId || pending || scheduled) return
    setPending(runId)
    try {
      const result = await window.api.speakerDiarization.regenerate(runId)
      if (useArchiveStore.getState().selectedServiceRunId !== runId) return
      const outcome = result.data
      if (!result.success || !outcome || outcome.status === 'failed') throw new Error()
      if (outcome.status !== 'ok') {
        const message =
          outcome.status === 'cancelled'
            ? 'Speaker detection cancelled.'
            : (skipMessages[outcome.reason ?? ''] ?? 'Speaker detection skipped. Try again.')
        toast(message, 'warning')
        if (outcome.reason === 'already-running') reloadDetail()
        void useSpeakerPackStore.getState().refresh()
        return
      }
      if (!outcome.run || outcome.run.status !== 'COMPLETE') throw new Error()
      if (outcome.run.profileId === 'manual_baseline') {
        toast('Automatic detection was unavailable. Only manual labels are available.', 'warning')
      } else if (outcome.summary?.turnCount === 0) {
        toast('No speech was detected in this recording.', 'warning')
      }
      reloadDetail()
    } catch {
      if (useArchiveStore.getState().selectedServiceRunId === runId) {
        toast('Could not detect speakers. Check the recording and try again.', 'warning')
        void useSpeakerPackStore.getState().refresh()
      }
    } finally {
      setPending(null)
    }
  }

  return { detect, pending: scheduled ? runId : pending }
}
