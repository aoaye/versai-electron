import type { AudioDeviceInfo } from '../../../shared/audioCapture'
import type { AudioPermissionState } from '../stores/audioCaptureStore'
import { shouldResetMissingInputDevice } from './missingInputDevice'

export function shouldStopCancelledStart(
  cancelled: boolean,
  resultGeneration: number,
  currentGeneration: number
): boolean {
  return cancelled && resultGeneration === currentGeneration
}

/** Only the in-flight start that still owns the live session may mark the UI as capturing. */
export function shouldApplySuccessfulStart(input: {
  cancelled: boolean
  started: boolean
  resultGeneration: number
  currentGeneration: number
  isRunning: boolean
}): boolean {
  return (
    !input.cancelled &&
    input.started &&
    input.isRunning &&
    input.resultGeneration === input.currentGeneration
  )
}

export function isLiveAudioCaptureCancelled(input: {
  unmounted: boolean
  enabled: boolean
}): boolean {
  return input.unmounted || !input.enabled
}

/** `undefined` means leave the stored device id unchanged. */
export function selectedDeviceIdAfterStart(input: {
  fallbackToDefault: boolean
  selectedId: string
  devices: AudioDeviceInfo[]
  permission: AudioPermissionState
}): string | undefined {
  if (input.fallbackToDefault) return ''
  if (
    shouldResetMissingInputDevice({
      selectedId: input.selectedId,
      devices: input.devices,
      permission: input.permission
    })
  ) {
    return ''
  }
  return undefined
}
