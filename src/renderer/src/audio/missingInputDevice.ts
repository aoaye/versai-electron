import type { AudioDeviceInfo } from '../../../shared/audioCapture'
import type { AudioPermissionState } from '../stores/audioCaptureStore'

export const INPUT_DEVICE_DISCONNECTED_MESSAGE =
  'The input device was disconnected. Choose another microphone and try again.'

export function shouldResetMissingInputDevice(input: {
  selectedId: string
  devices: AudioDeviceInfo[]
  permission: AudioPermissionState
}): boolean {
  if (!input.selectedId) return false
  const identifiable = input.devices.filter((device) => device.deviceId)
  if (identifiable.length === 0) return false
  return !identifiable.some((device) => device.deviceId === input.selectedId)
}

/** True when capture is live but the selected (or last remaining) input is gone. */
export function shouldStopCaptureAfterDeviceListChange(input: {
  isCapturing: boolean
  selectedId: string
  devices: AudioDeviceInfo[]
}): boolean {
  if (!input.isCapturing) return false
  const identifiable = input.devices.filter((device) => device.deviceId)
  if (identifiable.length === 0) return false
  if (!input.selectedId) return false
  return !identifiable.some((device) => device.deviceId === input.selectedId)
}

/** Replug / new inputs should resume capture while it remains enabled. */
export function shouldRestartCaptureAfterDeviceListChange(input: {
  enabled: boolean
  isRunning: boolean
  permission: AudioPermissionState
  devices: AudioDeviceInfo[]
}): boolean {
  if (!input.enabled || input.isRunning || input.permission === 'denied') return false
  return input.devices.some((device) => device.deviceId)
}

/** Skip a settings-effect restart when capture is already on the desired device. */
export function shouldSkipRedundantCaptureStart(input: {
  enabled: boolean
  isRunning: boolean
  desiredDeviceId: string
  desiredProcessing: boolean
  appliedDeviceId: string | null
  appliedProcessing: boolean | null
}): boolean {
  if (!input.enabled || !input.isRunning) return false
  if (input.appliedDeviceId === null || input.appliedProcessing === null) return false
  return (
    input.appliedDeviceId === input.desiredDeviceId &&
    input.appliedProcessing === input.desiredProcessing
  )
}

export function shouldApplyDeviceListResult(
  resultGeneration: number,
  currentGeneration: number
): boolean {
  return resultGeneration === currentGeneration
}

/** Do not let a pre-permission empty enumerate clobber a labeled list. */
export function shouldReplaceDeviceList(input: {
  next: AudioDeviceInfo[]
  current: AudioDeviceInfo[]
}): boolean {
  const nextIdentifiable = input.next.filter((device) => device.deviceId)
  const currentIdentifiable = input.current.filter((device) => device.deviceId)
  if (nextIdentifiable.length === 0 && currentIdentifiable.length > 0) return false
  return true
}
