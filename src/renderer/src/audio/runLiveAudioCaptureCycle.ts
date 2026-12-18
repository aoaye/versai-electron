import { audioCaptureService } from './audioCaptureService'
import {
  selectedDeviceIdAfterStart,
  shouldApplySuccessfulStart,
  shouldStopCancelledStart
} from './captureStartFollowUp'
import { shouldReplaceDeviceList } from './missingInputDevice'
import { useAudioCaptureStore } from '../stores/audioCaptureStore'
import { useSettingsStore } from '../stores/settingsStore'

export interface LiveAudioCycleResult {
  appliedDeviceId: string
  processing: boolean
  persistDeviceId?: string
}

export async function runLiveAudioCaptureCycle(
  cancelled: () => boolean
): Promise<LiveAudioCycleResult | null> {
  const store = useAudioCaptureStore.getState()
  const settings = useSettingsStore.getState()
  const processing = settings.audioProcessingEnabled !== false
  if (!settings.audioCaptureEnabled) {
    audioCaptureService.setLiveCaptureEnabled?.(false)
    // Keep the MediaStream alive while an optional service recording tee is active (VRS-141).
    if (audioCaptureService.isRecordingTeeEnabled) {
      store.setIsCapturing(false)
      store.setLevelRms(0)
      store.setError(null)
      return null
    }
    audioCaptureService.stop()
    store.setIsCapturing(false)
    store.setLevelRms(0)
    store.setError(null)
    return null
  }

  audioCaptureService.setLiveCaptureEnabled?.(true)
  // Reuse an already recording stream. Reopening it would create an audio gap.
  if (audioCaptureService.isRecordingTeeEnabled && audioCaptureService.isRunning) {
    store.setIsCapturing(true)
    store.setPermission('granted')
    store.setError(null)
    return { appliedDeviceId: settings.audioInputDeviceId || '', processing }
  }
  store.setError(null)
  store.setIsCapturing(false)
  store.setLevelRms(0)
  if (store.permission !== 'granted') {
    store.setPermission('unknown')
  }
  try {
    const result = await audioCaptureService.start({
      deviceId: settings.audioInputDeviceId || undefined,
      processingEnabled: processing,
      liveCaptureEnabled: true
    })
    if (
      shouldStopCancelledStart(
        cancelled(),
        result.generation,
        audioCaptureService.currentGeneration
      )
    ) {
      audioCaptureService.stopIfGeneration(result.generation)
      return null
    }
    if (
      !shouldApplySuccessfulStart({
        cancelled: cancelled(),
        started: result.started,
        resultGeneration: result.generation,
        currentGeneration: audioCaptureService.currentGeneration,
        isRunning: audioCaptureService.isRunning
      })
    ) {
      return null
    }
    store.setIsCapturing(true)
    store.setPermission('granted')
    const devices = await audioCaptureService.listDevices()
    if (cancelled()) {
      audioCaptureService.stopIfGeneration(result.generation)
      store.setIsCapturing(false)
      store.setLevelRms(0)
      return null
    }
    const ui = useAudioCaptureStore.getState()
    if (shouldReplaceDeviceList({ next: devices, current: ui.devices })) {
      ui.setDevices(devices)
    }
    const nextDeviceId = selectedDeviceIdAfterStart({
      fallbackToDefault: result.fallbackToDefault,
      selectedId: useSettingsStore.getState().audioInputDeviceId,
      devices,
      permission: 'granted'
    })
    const appliedDeviceId = result.fallbackToDefault
      ? ''
      : nextDeviceId !== undefined
        ? nextDeviceId
        : useSettingsStore.getState().audioInputDeviceId || ''
    return {
      appliedDeviceId,
      processing,
      persistDeviceId:
        nextDeviceId !== undefined &&
        nextDeviceId !== useSettingsStore.getState().audioInputDeviceId
          ? nextDeviceId
          : undefined
    }
  } catch {
    if (cancelled()) return null
    audioCaptureService.stop()
    store.setIsCapturing(false)
    store.setLevelRms(0)
    return null
  }
}
