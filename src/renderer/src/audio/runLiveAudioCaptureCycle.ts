import { audioCaptureService } from './audioCaptureService'
import {
  selectedDeviceIdAfterStart,
  shouldApplySuccessfulStart,
  shouldStopCancelledStart
} from './captureStartFollowUp'
import { shouldReplaceDeviceList } from './missingInputDevice'
import { useAudioCaptureStore } from '../stores/audioCaptureStore'
import { useSettingsStore } from '../stores/settingsStore'
import { isLtcConsumerEligible, shouldKeepMicCaptureAlive } from './micConsumers'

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
  const ltcActive =
    isLtcConsumerEligible({
      ltcEnabled: Boolean(settings.ltcEnabled),
      ltcAudioDeviceId: settings.ltcAudioDeviceId,
      audioInputDeviceId: settings.audioInputDeviceId
    }) || audioCaptureService.currentLtcChannelIndex >= 0
  if (!settings.audioCaptureEnabled) {
    audioCaptureService.setLiveCaptureEnabled?.(false)
    // Keep the MediaStream alive while recording or LTC timecode is still active (VRS-141 / VRS-365).
    if (audioCaptureService.isRecordingTeeEnabled || ltcActive) {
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
  // Reuse an already recording or LTC stream. Reopening it would create an audio gap.
  if ((audioCaptureService.isRecordingTeeEnabled || ltcActive) && audioCaptureService.isRunning) {
    store.setIsCapturing(true)
    store.setPermission('granted')
    store.setError(null)
    return { appliedDeviceId: settings.audioInputDeviceId || '', processing }
  }
  // If another consumer (recording or LTC) is already opening the stream, wait for it
  // instead of bumping startGeneration and cancelling the pending open (VRS-365).
  if (audioCaptureService.isOpening) {
    await audioCaptureService.waitForPendingStart?.().catch(() => null)
    if (cancelled()) return null
    if (audioCaptureService.isRunning) {
      store.setIsCapturing(true)
      store.setPermission('granted')
      store.setError(null)
      return { appliedDeviceId: settings.audioInputDeviceId || '', processing }
    }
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
      if (!shouldKeepMicCaptureAlive({ transcriptionEnabled: false })) {
        audioCaptureService.stopIfGeneration(result.generation)
      }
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
      if (!shouldKeepMicCaptureAlive({ transcriptionEnabled: false })) {
        audioCaptureService.stopIfGeneration(result.generation)
      }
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
    if (!shouldKeepMicCaptureAlive({ transcriptionEnabled: false })) {
      audioCaptureService.stop()
    }
    store.setIsCapturing(false)
    store.setLevelRms(0)
    return null
  }
}
