import { useEffect, useRef } from 'react'
import { useAudioCaptureStore } from '../stores'
import { LiveMicIcon } from '../components/workspace/TitleBar'
import type { ToastOptions, ToastType } from '../components/ui/Toast'

export const LIVE_MIC_ACTIVE_MESSAGE = 'Microphone active — live audio capture enabled'

/**
 * Fires a toast notification with the red LiveMicIcon on a `false -> true`
 * capture transition so the icon visibly hands off into the TitleBar toolbar.
 */
export function useAudioCaptureToast(
  toast: (message: string, type?: ToastType, durationOrOptions?: number | ToastOptions) => string
): void {
  const isCapturing = useAudioCaptureStore((s) => s.isCapturing)
  const prevCapturingRef = useRef(isCapturing)

  useEffect(() => {
    const wasCapturing = prevCapturingRef.current
    prevCapturingRef.current = isCapturing
    if (!wasCapturing && isCapturing) {
      toast(LIVE_MIC_ACTIVE_MESSAGE, 'info', {
        duration: 3500,
        icon: <LiveMicIcon size={14} />
      })
    }
  }, [isCapturing, toast])
}
