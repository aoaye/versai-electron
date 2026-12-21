import { useEffect } from 'react'
import { diagLog } from '../diagnostics/log'
import { useAudioCaptureStore } from '../stores/audioCaptureStore'
import { useSettingsStore } from '../stores/settingsStore'

/** Starts/stops the transcription host with live capture. Visibility of the panel is unrelated. */
export function useLiveTranscription(): void {
  const audioCaptureEnabled = useSettingsStore((s) => s.audioCaptureEnabled)
  const performanceMode = useSettingsStore((s) => s.performanceMode)
  const spokenLanguage = useSettingsStore((s) => s.spokenLanguage)

  useEffect(() => {
    if (!window.api?.transcription) return
    if (!audioCaptureEnabled) {
      const store = useAudioCaptureStore.getState()
      store.setTranscriptionError(null)
      store.setTranscriptionPhase('idle')
      void window.api.transcription.stop()
      return
    }
    let cancelled = false
    let receivedStatus = false
    let startSettled = false
    useAudioCaptureStore.getState().setTranscriptionPhase('loading')
    const unsubscribe = window.api.transcription.onStatus?.((status) => {
      if (cancelled) return
      // Ignore stale 'idle' from the prior effect's stop() while the new start() is still loading.
      if (!startSettled && !receivedStatus && status.phase === 'idle') return
      receivedStatus = true
      const store = useAudioCaptureStore.getState()
      store.setTranscriptionError(status.error)
      store.setTranscriptionPhase(status.phase)
    })
    void window.api.transcription
      .start({ performanceMode, spokenLanguage })
      .then((result) => {
        if (cancelled) return
        startSettled = true
        const store = useAudioCaptureStore.getState()
        if (result && result.success === false) {
          const message = result.error?.message ?? 'Transcription failed to start'
          diagLog.error('transcription', message)
          store.setTranscriptionError(message)
          store.setTranscriptionPhase('error')
          return
        }
        const statusError = result?.data?.error
        if (statusError) {
          diagLog.error('transcription', statusError)
          store.setTranscriptionError(statusError)
          store.setTranscriptionPhase(result?.data?.phase ?? 'error')
          return
        }
        if (!receivedStatus) {
          store.setTranscriptionError(null)
          store.setTranscriptionPhase(result?.data?.phase ?? 'running')
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return
        startSettled = true
        const message = error instanceof Error ? error.message : 'Transcription failed to start'
        diagLog.error('transcription', message)
        const store = useAudioCaptureStore.getState()
        store.setTranscriptionError(message)
        store.setTranscriptionPhase('error')
      })
    return () => {
      cancelled = true
      unsubscribe?.()
      useAudioCaptureStore.getState().setTranscriptionPhase('idle')
      void window.api.transcription?.stop()
    }
  }, [audioCaptureEnabled, performanceMode, spokenLanguage])
}
