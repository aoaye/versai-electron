import { create } from 'zustand'
import { SYSTEM_DEFAULT_AUDIO_DEVICE_ID } from '../../../shared/audioCapture'
import { createAudioTopology } from '../../../shared/audioTopology'
import { audioSampleAdapter } from '../../../shared/serviceClockAdapters'
import type {
  ServiceRecordingMetadata,
  ServiceRecordingStatus
} from '../../../shared/serviceRecording'
import { audioCaptureService } from '../audio/audioCaptureService'
import {
  ensureServiceRunForFallback,
  ensureServiceRunForLive
} from '../live/serviceEventInstrumentation'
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

async function ensureCaptureForRecording(deviceId: string): Promise<void> {
  if (audioCaptureService.isRunning) return
  const processing = useSettingsStore.getState().audioProcessingEnabled !== false
  const resolved = !deviceId || deviceId === SYSTEM_DEFAULT_AUDIO_DEVICE_ID ? undefined : deviceId
  const result = await audioCaptureService.start({
    deviceId: resolved,
    processingEnabled: processing
  })
  if (!result.started) {
    throw new Error('Could not start audio capture for recording.')
  }
}

export const useServiceRecordingStore = create<ServiceRecordingState>((set, get) => ({
  active: false,
  status: null,
  lastError: null,
  runOverrideEnabled: null,
  preflightOpen: false,
  mappingSegmentId: null,

  openPreflight: () => set({ preflightOpen: true, lastError: null }),
  closePreflight: () => set({ preflightOpen: false }),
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

    let writerStarted = false
    try {
      // Await fallback so we have an ACTIVE run id before starting the writer.
      const runId = await ensureServiceRunForLive({ startSource: 'RECORDING' })
      if (!runId) {
        // Also notify via the fire-and-forget helper path for consistency.
        ensureServiceRunForFallback('RECORDING')
        throw new Error(
          get().lastError ||
            'Could not start a service run for recording. End or discard an interrupted run first.'
        )
      }

      const settings = useSettingsStore.getState()
      const deviceId = settings.audioInputDeviceId || SYSTEM_DEFAULT_AUDIO_DEVICE_ID

      let topology = useAudioTopologyStore.getState().deviceTopology
      const inspectId =
        !deviceId || deviceId === SYSTEM_DEFAULT_AUDIO_DEVICE_ID ? undefined : deviceId
      if (!topology) {
        topology = await audioCaptureService.inspectDeviceTopology(inspectId)
        useAudioTopologyStore.getState().setDeviceTopology(deviceId, topology)
      }

      // Open capture first; enable the tee only after the main writer is ready.
      await ensureCaptureForRecording(deviceId)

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
          idPrefix: `device:${deviceId || 'default'}`,
          layout: channelCount === 1 ? 'mono' : channelCount === 2 ? 'stereo' : topology.layout,
          sampleRate: topology.sampleRate ?? sampleRate,
          sampleFormat: topology.sampleFormat,
          warning:
            channelCount !== topology.channelCount
              ? `Live capture channel count (${channelCount}) differed from inspect (${topology.channelCount}).`
              : topology.warning
        })
        useAudioTopologyStore.getState().setDeviceTopology(deviceId, topology)
      }

      const snap = await window.api.serviceClock.getSnapshot()
      if (!snap.success || !snap.data?.active || !snap.data.runId) {
        throw new Error('Service clock is not active; cannot align recording samples.')
      }

      const serviceTimeOriginUs = snap.data.serviceUs ?? 0
      const startRes = await window.api.recording.start({
        serviceRunId: snap.data.runId,
        deviceId,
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
      const message = error instanceof Error ? error.message : String(error)
      set({ lastError: message, active: false, status: idleStatus(), preflightOpen: false })
      return false
    }
  },

  stopRecording: async () => {
    try {
      audioCaptureService.setRecordingEnabled(false)
      const segmentId = get().mappingSegmentId
      if (segmentId) {
        const snap = await window.api.serviceClock.getSnapshot()
        const endUs = snap.success && snap.data?.serviceUs != null ? snap.data.serviceUs : 0
        try {
          await window.api.serviceClock.closeMapping(segmentId, endUs)
        } catch {
          // closing mapping is best-effort on stop
        }
      }
      const res = await window.api.recording.stop()
      if (!res.success || !res.data) {
        throw new Error(res.error?.message || 'Failed to stop recording.')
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
      const statusRes = await window.api.recording?.status?.()
      const stillActive = Boolean(statusRes?.success && statusRes.data?.active)
      set({
        lastError: message,
        active: stillActive,
        status: statusRes?.success && statusRes.data ? statusRes.data : get().status
      })
      // Keep tee aligned with main: on if still writing, off if finalized.
      audioCaptureService.setRecordingEnabled(stillActive)
      return null
    }
  },

  wipeAll: async () => {
    try {
      if (get().active) {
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
