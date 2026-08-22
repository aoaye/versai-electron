import { useEffect } from 'react'
import { diagLog } from '../diagnostics/log'
import { useAudioCaptureStore } from '../stores/audioCaptureStore'
import { useSettingsStore } from '../stores/settingsStore'

/** Starts/stops the transcription host with live capture. Visibility of the panel is unrelated. */
export function useLiveTranscription(): void {
  const audioCaptureEnabled = useSettingsStore((s) => s.audioCaptureEnabled)

  useEffect(() => {
    if (!window.api?.transcription) return
    if (!audioCaptureEnabled) {
      useAudioCaptureStore.getState().setTranscriptionError(null)
      void window.api.transcription.stop()
      return
    }
    let cancelled = false
    void window.api.transcription.start({ policy: 'windowed', windowMs: 500 }).then((result) => {
      if (cancelled) return
      if (result && result.success === false) {
        const message = result.error?.message ?? 'Transcription failed to start'
        diagLog.error('transcription', message)
        useAudioCaptureStore.getState().setTranscriptionError(message)
        return
      }
      const statusError = result?.data?.error
      if (statusError) {
        diagLog.error('transcription', statusError)
        useAudioCaptureStore.getState().setTranscriptionError(statusError)
        return
      }
      useAudioCaptureStore.getState().setTranscriptionError(null)
    })
    return () => {
      cancelled = true
      void window.api.transcription?.stop()
    }
  }, [audioCaptureEnabled])
}
