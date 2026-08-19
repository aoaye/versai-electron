import { useEffect } from 'react'
import { diagLog } from '../diagnostics/log'
import { useSettingsStore } from '../stores/settingsStore'

/** Starts/stops the transcription host with live capture. Visibility of the panel is unrelated. */
export function useLiveTranscription(): void {
  const audioCaptureEnabled = useSettingsStore((s) => s.audioCaptureEnabled)

  useEffect(() => {
    if (!window.api?.transcription) return
    if (!audioCaptureEnabled) {
      void window.api.transcription.stop()
      return
    }
    void window.api.transcription.start({ policy: 'windowed', windowMs: 500 }).then((result) => {
      if (result && result.success === false) {
        diagLog.error('transcription', result.error?.message ?? 'Transcription failed to start')
      }
    })
    return () => {
      void window.api.transcription?.stop()
    }
  }, [audioCaptureEnabled])
}
