import { useCallback, useEffect, useRef } from 'react'
import { audioCaptureService } from '../audio/audioCaptureService'
import { isLtcConsumerEligible } from '../audio/micConsumers'
import { isLiveAudioCaptureCancelled } from '../audio/captureStartFollowUp'
import {
  INPUT_DEVICE_DISCONNECTED_MESSAGE,
  shouldApplyDeviceListResult,
  shouldReplaceDeviceList,
  shouldResetMissingInputDevice,
  shouldRestartCaptureAfterDeviceListChange,
  shouldSkipRedundantCaptureStart,
  shouldStopCaptureAfterDeviceListChange
} from '../audio/missingInputDevice'
import {
  runLiveAudioCaptureCycle,
  type LiveAudioCycleResult
} from '../audio/runLiveAudioCaptureCycle'
import { useAudioCaptureStore } from '../stores/audioCaptureStore'
import { useAudioTopologyStore } from '../stores/audioTopologyStore'
import { useSettingsStore } from '../stores/settingsStore'

const LEVEL_THROTTLE_MS = 100

export function useLiveAudioCapture(): void {
  const audioCaptureEnabled = useSettingsStore((s) => s.audioCaptureEnabled)
  const audioInputDeviceId = useSettingsStore((s) => s.audioInputDeviceId)
  const audioProcessingEnabled = useSettingsStore((s) => s.audioProcessingEnabled)
  const audioChannelMode = useSettingsStore((s) => s.audioChannelMode)
  const lastLevelAt = useRef(0)
  const mountedRef = useRef(true)
  const appliedRef = useRef<{ deviceId: string; processing: boolean } | null>(null)

  const applyCycleResult = useCallback((applied: LiveAudioCycleResult | null): void => {
    appliedRef.current = applied
      ? { deviceId: applied.appliedDeviceId, processing: applied.processing }
      : null
    if (applied?.persistDeviceId === undefined) return
    void useSettingsStore.getState().updateSettings({
      audioInputDeviceId: applied.persistDeviceId
    })
  }, [])

  const captureNoLongerDesired = useCallback(
    () =>
      isLiveAudioCaptureCancelled({
        unmounted: !mountedRef.current,
        enabled: useSettingsStore.getState().audioCaptureEnabled
      }),
    []
  )

  useEffect(() => {
    const unlevel = audioCaptureService.onLevel((rms) => {
      const now = Date.now()
      if (now - lastLevelAt.current < LEVEL_THROTTLE_MS) return
      lastLevelAt.current = now
      useAudioCaptureStore.getState().setLevelRms(rms)
    })
    const unerror = audioCaptureService.onError((message) => {
      const store = useAudioCaptureStore.getState()
      store.setError(message)
      store.setIsCapturing(false)
      if (message.includes('denied')) {
        store.setPermission('denied')
      }
    })
    return () => {
      unlevel()
      unerror()
    }
  }, [])

  useEffect(() => {
    let listGeneration = 0
    const refreshDevices = (source: 'mount' | 'devicechange'): void => {
      const generation = ++listGeneration
      void audioCaptureService.listDevices().then((devices) => {
        if (!shouldApplyDeviceListResult(generation, listGeneration)) return
        const ui = useAudioCaptureStore.getState()
        if (
          shouldReplaceDeviceList({
            next: devices,
            current: ui.devices
          })
        ) {
          ui.setDevices(devices)
        }
        if (source === 'devicechange') {
          useAudioTopologyStore.getState().invalidateDeviceTopology()
        }
        const selected = useSettingsStore.getState().audioInputDeviceId
        if (
          shouldResetMissingInputDevice({
            selectedId: selected,
            devices,
            permission: ui.permission
          })
        ) {
          void useSettingsStore.getState().updateSettings({ audioInputDeviceId: '' })
        }
        if (
          shouldStopCaptureAfterDeviceListChange({
            isCapturing: ui.isCapturing || audioCaptureService.isRunning,
            selectedId: selected,
            devices
          })
        ) {
          audioCaptureService.stop()
          ui.setIsCapturing(false)
          ui.setLevelRms(0)
          ui.setError(INPUT_DEVICE_DISCONNECTED_MESSAGE)
        }
        if (source === 'devicechange') {
          const settingsNow = useSettingsStore.getState()
          const permissionNow = useAudioCaptureStore.getState().permission
          const runningOrOpening = audioCaptureService.isRunning || audioCaptureService.isOpening
          if (
            shouldRestartCaptureAfterDeviceListChange({
              enabled: settingsNow.audioCaptureEnabled,
              isRunning: runningOrOpening,
              permission: permissionNow,
              devices
            })
          ) {
            void runLiveAudioCaptureCycle(captureNoLongerDesired).then((applied) => {
              if (applied) applyCycleResult(applied)
            })
          } else if (
            shouldRestartCaptureAfterDeviceListChange({
              enabled: isLtcConsumerEligible({
                ltcEnabled: settingsNow.ltcEnabled,
                ltcAudioDeviceId: settingsNow.ltcAudioDeviceId,
                audioInputDeviceId: settingsNow.audioInputDeviceId
              }),
              isRunning: runningOrOpening,
              permission: permissionNow,
              devices
            })
          ) {
            void audioCaptureService
              .start({
                deviceId: settingsNow.audioInputDeviceId || undefined,
                processingEnabled: settingsNow.audioProcessingEnabled !== false,
                liveCaptureEnabled: false
              })
              .then((res) => {
                if (res.started && useSettingsStore.getState().ltcEnabled) {
                  audioCaptureService.setLtcChannelIndex(
                    useSettingsStore.getState().ltcChannelIndex
                  )
                }
              })
              .catch(() => undefined)
          }
        }
      })
    }

    refreshDevices('mount')
    const devices = navigator.mediaDevices
    const onDeviceChange = (): void => refreshDevices('devicechange')
    devices?.addEventListener?.('devicechange', onDeviceChange)
    return () => {
      devices?.removeEventListener?.('devicechange', onDeviceChange)
    }
  }, [captureNoLongerDesired, applyCycleResult])

  useEffect(() => {
    let cancelled = false
    audioCaptureService.setLiveCaptureEnabled?.(Boolean(audioCaptureEnabled))
    if (
      shouldSkipRedundantCaptureStart({
        enabled: audioCaptureEnabled,
        isRunning: audioCaptureService.isRunning,
        desiredDeviceId: audioInputDeviceId || '',
        desiredProcessing: audioProcessingEnabled !== false,
        appliedDeviceId: appliedRef.current?.deviceId ?? null,
        appliedProcessing: appliedRef.current?.processing ?? null
      })
    ) {
      return
    }
    void runLiveAudioCaptureCycle(() => cancelled || captureNoLongerDesired()).then((applied) => {
      if (cancelled) return
      if (applied) {
        applyCycleResult(applied)
        return
      }
      if (!useSettingsStore.getState().audioCaptureEnabled) {
        applyCycleResult(null)
      }
    })
    return () => {
      cancelled = true
    }
  }, [
    audioCaptureEnabled,
    audioInputDeviceId,
    audioProcessingEnabled,
    captureNoLongerDesired,
    applyCycleResult
  ])

  useEffect(() => {
    audioCaptureService.setChannelMode?.(audioChannelMode)
  }, [audioChannelMode])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      audioCaptureService.stop()
    }
  }, [])
}
