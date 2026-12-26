import { create } from 'zustand'
import { SYSTEM_DEFAULT_AUDIO_DEVICE_ID } from '../../../shared/audioCapture'
import { createAudioTopology } from '../../../shared/audioTopology'
import { audioSampleAdapter } from '../../../shared/serviceClockAdapters'
import type {
  ServiceRecordingMetadata,
  ServiceRecordingStatus
} from '../../../shared/serviceRecording'
import { audioCaptureService } from '../audio/audioCaptureService'
import { shouldKeepMicCaptureAlive } from '../audio/micConsumers'
import { ensureServiceRunForLive } from '../live/serviceEventInstrumentation'
import { useAudioTopologyStore } from './audioTopologyStore'
import { useSettingsStore } from './settingsStore'

export interface ServiceRecordingState {
  active: boolean
  status: ServiceRecordingStatus | null
  lastError: string | null
  /** Per-run override chosen in preflight; null when idle. */
  runOverrideEnabled: boolean | null
  preflightOpen: boolean
  mappingSegmentId: string | null

  openPreflight: () => void
  closePreflight: () => void
  startRecording: (recordThisRun: boolean) => Promise<boolean>
  stopRecording: () => Promise<ServiceRecordingMetadata | null>
  hydrateStatus: () => Promise<void>
  wipeAll: () => Promise<boolean>
  clearError: () => void
}

let startInFlightPromise: Promise<boolean> | null = null
let stopInFlightPromise: Promise<ServiceRecordingMetadata | null> | null = null

const idleStatus = (): ServiceRecordingStatus => ({
  active: false,
  recordingId: null,
  fileName: null,
  sampleCount: 0,
  channelCount: 0,
  sampleRate: 0,
  serviceRunId: null,
  startedAt: null
})

async function ensureCaptureForRecording(
  deviceId: string
): Promise<{ startedHere: boolean; fallbackToDefault: boolean }> {
  const settings = useSettingsStore.getState()
  const liveCaptureEnabled = Boolean(settings.audioCaptureEnabled)
  let pendingFallback = false
  if (audioCaptureService.isOpening) {
    const pending = await audioCaptureService.waitForPendingStart?.().catch(() => null)
    pendingFallback = Boolean(pending?.fallbackToDefault)
  }
  if (audioCaptureService.isRunning) {
    audioCaptureService.setLiveCaptureEnabled?.(liveCaptureEnabled)
    return { startedHere: false, fallbackToDefault: pendingFallback }
  }
  const processing = settings.audioProcessingEnabled !== false
  const resolved = !deviceId || deviceId === SYSTEM_DEFAULT_AUDIO_DEVICE_ID ? undefined : deviceId
  const result = await audioCaptureService.start({
    deviceId: resolved,
    processingEnabled: processing,
    liveCaptureEnabled
  })
  if (!result.started) {
    throw new Error('Could not start audio capture for recording.')
  }
  return { startedHere: true, fallbackToDefault: result.fallbackToDefault }
}

export const useServiceRecordingStore = create<ServiceRecordingState>((set, get) => ({
  active: false,
  status: null,
  lastError: null,
  runOverrideEnabled: null,
  preflightOpen: false,
  mappingSegmentId: null,

  openPreflight: () => {
    set({ preflightOpen: true, lastError: null })
    void import('./serviceStartPromptStore').then(({ useServiceStartPromptStore }) => {
      useServiceStartPromptStore.getState().openPrompt({
        trigger: 'record-audio',
        defaultRecord: true
      })
    })
  },
  closePreflight: () => {
    set({ preflightOpen: false })
    void import('./serviceStartPromptStore').then(({ useServiceStartPromptStore }) => {
      useServiceStartPromptStore.getState().close()
    })
  },
  clearError: () => set({ lastError: null }),

  hydrateStatus: async () => {
    const res = await window.api.recording?.status?.()
    if (!res?.success || !res.data) return
    if (!res.data.active) {
      set({ active: false, status: res.data })
      audioCaptureService.setRecordingEnabled(false)
      return
    }

    // Re-arm capture tee after renderer reload, or finalize an orphan writer.
    try {
      const settings = useSettingsStore.getState()
      const deviceId = settings.audioInputDeviceId || SYSTEM_DEFAULT_AUDIO_DEVICE_ID
      await ensureCaptureForRecording(deviceId)
      audioCaptureService.setRecordingEnabled(true)
      set({ active: true, status: res.data })
    } catch {
      try {
        await window.api.recording.stop()
      } catch {
        // ignore
      }
      audioCaptureService.setRecordingEnabled(false)
      if (!shouldKeepMicCaptureAlive({ recordingActive: false }) && audioCaptureService.isRunning) {
        audioCaptureService.stop()
      }
      set({
        active: false,
        status: idleStatus(),
        lastError: 'Active recording could not be resumed after reload and was finalized.'
      })
    }
  },

  startRecording: async (recordThisRun) => {
    set({ runOverrideEnabled: recordThisRun, lastError: null })
    if (!recordThisRun) {
      set({ preflightOpen: false })
      return false
    }

    if (stopInFlightPromise) await stopInFlightPromise
    if (get().active) {
      set({ preflightOpen: false })
      return true
    }
    if (!startInFlightPromise) {
      startInFlightPromise = (async () => {
        let writerStarted = false
        try {
          // Recording is a sub-function of a Service Session: ensure an ACTIVE parent run
          // cleanly without emitting an auto-start fallback warning notice.
          const runId = await ensureServiceRunForLive({
            startSource: 'RECORDING',
            suppressFallbackNotice: true
          })
          if (!runId) {
            throw new Error(
              get().lastError ||
                'Could not start a service run for recording. End or discard an interrupted run first.'
            )
          }

          const settings = useSettingsStore.getState()
          const deviceId = settings.audioInputDeviceId || SYSTEM_DEFAULT_AUDIO_DEVICE_ID
          const inspectId =
            !deviceId || deviceId === SYSTEM_DEFAULT_AUDIO_DEVICE_ID ? undefined : deviceId

          // Open capture first (or reuse active stream) so getUserMedia is never called twice.
          // Enable the tee only after the main writer is ready.
          const captureStart = await ensureCaptureForRecording(deviceId)

          const topologyDeviceId = captureStart.fallbackToDefault
            ? SYSTEM_DEFAULT_AUDIO_DEVICE_ID
            : deviceId
          const topologyState = useAudioTopologyStore.getState()
          let topology =
            topologyState.deviceTopology &&
            topologyState.deviceId === topologyDeviceId &&
            !captureStart.fallbackToDefault
              ? topologyState.deviceTopology
              : null
          if (!topology) {
            topology =
              audioCaptureService.getActiveTopology?.() ??
              (await audioCaptureService.inspectDeviceTopology(
                captureStart.fallbackToDefault ? undefined : inspectId
              ))
            useAudioTopologyStore.getState().setDeviceTopology(topologyDeviceId, topology)
          }

          const sampleRate =
            audioCaptureService.nativeSampleRate > 0
              ? audioCaptureService.nativeSampleRate
              : (topology.sampleRate ?? 48_000)
          const channelCount =
            audioCaptureService.captureChannelCount > 0
              ? audioCaptureService.captureChannelCount
              : topology.channelCount
          if (channelCount !== topology.channelCount) {
            topology = createAudioTopology({
              channelCount,
              provenance: topology.provenance,
              idPrefix: `device:${topologyDeviceId || 'default'}`,
              layout: channelCount === 1 ? 'mono' : channelCount === 2 ? 'stereo' : topology.layout,
              sampleRate: topology.sampleRate ?? sampleRate,
              sampleFormat: topology.sampleFormat,
              warning:
                channelCount !== topology.channelCount
                  ? `Live capture channel count (${channelCount}) differed from inspect (${topology.channelCount}).`
                  : topology.warning
            })
            useAudioTopologyStore.getState().setDeviceTopology(topologyDeviceId, topology)
          }

          const snap = await window.api.serviceClock.getSnapshot()
          if (!snap.success || !snap.data?.active || !snap.data.runId) {
            throw new Error('Service clock is not active; cannot align recording samples.')
          }

          if (snap.data.runId !== runId)
            throw new Error('The active service changed. Start recording again.')
          const serviceTimeOriginUs = snap.data.serviceUs ?? 0
          const startRes = await window.api.recording.start({
            serviceRunId: snap.data.runId,
            deviceId: topologyDeviceId,
            topology,
            sampleRate,
            channelCount,
            serviceTimeOriginUs,
            clockMappingSegmentIds: []
          })
          if (!startRes.success || !startRes.data) {
            throw new Error(startRes.error?.message || 'Failed to start recording writer.')
          }
          writerStarted = true

          const mapping = await window.api.serviceClock.appendMapping(
            audioSampleAdapter({
              serviceRunId: snap.data.runId,
              sourceId: `recording:${startRes.data.recordingId ?? deviceId}`,
              sampleAnchor: 0,
              sampleRate,
              serviceUsAnchor: serviceTimeOriginUs
            })
          )
          let mappingSegmentId: string | null = null
          if (mapping.success && mapping.data?.id) {
            mappingSegmentId = mapping.data.id
            await window.api.recording.addMappingSegment(mapping.data.id)
          }

          audioCaptureService.setRecordingEnabled(true)
          set({
            active: true,
            status: startRes.data,
            preflightOpen: false,
            mappingSegmentId,
            lastError: null
          })
          return true
        } catch (error) {
          audioCaptureService.setRecordingEnabled(false)
          if (writerStarted) {
            try {
              await window.api.recording.stop()
            } catch {
              // best-effort rollback so the next start is not blocked
            }
          }
          if (
            !shouldKeepMicCaptureAlive({ recordingActive: false }) &&
            audioCaptureService.isRunning
          ) {
            audioCaptureService.stop()
          }
          const message = error instanceof Error ? error.message : String(error)
          set({ lastError: message, active: false, status: idleStatus(), preflightOpen: false })
          return false
        }
      })().finally(() => {
        startInFlightPromise = null
      })
    }
    return startInFlightPromise
  },

  stopRecording: async () => {
    if (startInFlightPromise && !(await startInFlightPromise)) return null
    if (stopInFlightPromise) return stopInFlightPromise
    stopInFlightPromise = (async () => {
      try {
        audioCaptureService.setRecordingEnabled(false)
        const segmentId = get().mappingSegmentId
        if (segmentId) {
          try {
            const snap = await window.api.serviceClock.getSnapshot()
            if (
              snap.success &&
              snap.data?.serviceUs != null &&
              snap.data.runId === get().status?.serviceRunId
            ) {
              await window.api.serviceClock.closeMapping(segmentId, snap.data.serviceUs)
            }
          } catch {
            // closing mapping is best-effort on stop
          }
        }
        const res = await window.api.recording.stop()
        if (!res.success || !res.data) {
          throw new Error(res.error?.message || 'Failed to stop recording.')
        }
        if (
          !shouldKeepMicCaptureAlive({ recordingActive: false }) &&
          audioCaptureService.isRunning
        ) {
          audioCaptureService.stop()
        }
        set({
          active: false,
          status: idleStatus(),
          mappingSegmentId: null,
          runOverrideEnabled: null,
          lastError: null
        })
        return res.data
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        const statusRes = await window.api.recording?.status?.().catch(() => undefined)
        const stillActive =
          statusRes?.success && statusRes.data ? statusRes.data.active : get().active
        set({
          lastError: message,
          active: stillActive,
          status: statusRes?.success && statusRes.data ? statusRes.data : get().status
        })
        // Keep tee aligned with main: on if still writing, off if finalized.
        audioCaptureService.setRecordingEnabled(stillActive)
        if (
          !stillActive &&
          !shouldKeepMicCaptureAlive({ recordingActive: false }) &&
          audioCaptureService.isRunning
        ) {
          audioCaptureService.stop()
        }
        return null
      } finally {
        stopInFlightPromise = null
      }
    })()
    return stopInFlightPromise
  },

  wipeAll: async () => {
    try {
      if (get().active || startInFlightPromise || stopInFlightPromise) {
        throw new Error('Stop recording before deleting all recordings.')
      }
      const res = await window.api.recording.wipe()
      if (!res.success) {
        throw new Error(res.error?.message || 'Failed to wipe recordings.')
      }
      return true
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      set({ lastError: message })
      return false
    }
  }
}))
