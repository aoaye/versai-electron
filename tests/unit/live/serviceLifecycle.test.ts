/**
 * @jest-environment jsdom
 */
import { audioCaptureService } from '../../../src/renderer/src/audio/audioCaptureService'
import {
  discardServiceSession,
  endServiceSession,
  startServiceSession
} from '../../../src/renderer/src/live/serviceLifecycle'
import { useServiceEventStore } from '../../../src/renderer/src/stores/serviceEventStore'
import { useServiceRecordingStore } from '../../../src/renderer/src/stores/serviceRecordingStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import type { ServiceRun } from '../../../src/shared/serviceEvents'

function makeRun(overrides: Partial<ServiceRun> = {}): ServiceRun {
  const now = new Date('2026-11-21T10:00:00Z')
  return {
    id: 'run-1',
    planId: null,
    title: 'Sunday Morning',
    startedAt: now,
    endedAt: null,
    startSource: 'EXPLICIT',
    status: 'ACTIVE',
    capabilitySnapshot: null,
    createdAt: now,
    ...overrides
  }
}

describe('serviceLifecycle (CLN-20)', () => {
  let startCaptureSpy: jest.SpyInstance
  let stopCaptureSpy: jest.SpyInstance
  let setRecordingEnabledSpy: jest.SpyInstance
  let inspectSpy: jest.SpyInstance

  beforeEach(() => {
    useServiceEventStore.setState({
      openRun: null,
      fallbackNotice: null,
      lastError: null,
      elapsedMs: 0,
      planTitleHint: null,
      planIdHint: null,
      lastEndedRunId: null
    })
    useServiceRecordingStore.setState({
      active: false,
      status: null,
      lastError: null,
      runOverrideEnabled: null,
      preflightOpen: false,
      mappingSegmentId: null
    })
    useSettingsStore.setState({
      audioCaptureEnabled: false,
      audioInputDeviceId: 'system-default'
    })

    startCaptureSpy = jest.spyOn(audioCaptureService, 'start').mockResolvedValue({
      generation: 1,
      started: true,
      fallbackToDefault: false
    })
    stopCaptureSpy = jest.spyOn(audioCaptureService, 'stop').mockImplementation(() => {})
    setRecordingEnabledSpy = jest
      .spyOn(audioCaptureService, 'setRecordingEnabled')
      .mockImplementation(() => {})
    inspectSpy = jest.spyOn(audioCaptureService, 'inspectDeviceTopology').mockResolvedValue({
      source: 'microphone',
      deviceId: 'system-default',
      deviceLabel: 'Default Mic',
      channelCount: 1,
      layout: 'mono',
      layoutKnown: true,
      channels: [{ index: 0, role: 'MAIN_L', name: 'Channel 1' }],
      sampleRate: 48_000,
      sampleFormat: null
    } as never)
  })

  afterEach(() => {
    startCaptureSpy.mockRestore()
    stopCaptureSpy.mockRestore()
    setRecordingEnabledSpy.mockRestore()
    inspectSpy.mockRestore()
    delete (window as unknown as { api?: unknown }).api
  })

  function installMockApi(overrides?: {
    startRunImpl?: (input: { startSource: string; title: string }) => Promise<unknown>
    stopRecordingImpl?: () => Promise<unknown>
    recordingStatusImpl?: () => Promise<unknown>
  }): {
    startRun: jest.Mock
    endRun: jest.Mock
    discardRun: jest.Mock
    recStart: jest.Mock
    recStop: jest.Mock
    recStatus: jest.Mock
  } {
    const startRun = jest.fn(
      overrides?.startRunImpl ??
        (async (input: { startSource: string; title: string }) => ({
          success: true,
          data: makeRun({
            startSource: input.startSource as ServiceRun['startSource'],
            title: input.title
          })
        }))
    )
    const endRun = jest.fn(async (runId: string) => ({
      success: true,
      data: makeRun({ id: runId, status: 'ENDED', endedAt: new Date('2026-11-21T11:00:00Z') })
    }))
    const discardRun = jest.fn(async () => ({ success: true }))
    const recStart = jest.fn(async () => ({
      success: true,
      data: {
        active: true,
        recordingId: 'rec-1',
        fileName: 'rec-1.wav',
        serviceRunId: 'run-1',
        startedAt: Date.now(),
        durationMs: 0,
        bytesWritten: 0,
        sampleRate: 48_000,
        channels: 1
      }
    }))
    const recStop = jest.fn(
      overrides?.stopRecordingImpl ??
        (async () => ({
          success: true,
          data: { recordingId: 'rec-1', fileName: 'rec-1.wav', durationMs: 1200 }
        }))
    )
    const recStatus = jest.fn(
      overrides?.recordingStatusImpl ?? (async () => ({ success: true, data: { active: false } }))
    )

    ;(window as unknown as { api: unknown }).api = {
      serviceEvents: {
        startRun,
        endRun,
        discardRun,
        getOpenRun: jest.fn(),
        appendBatch: jest.fn(),
        list: jest.fn()
      },
      recording: {
        start: recStart,
        stop: recStop,
        status: recStatus,
        addMappingSegment: jest.fn().mockResolvedValue({ success: true })
      },
      serviceClock: {
        getSnapshot: jest.fn().mockResolvedValue({
          success: true,
          data: { active: true, runId: 'run-1', serviceUs: 1_000_000 }
        }),
        appendMapping: jest.fn().mockResolvedValue({ success: true, data: { id: 'map-1' } }),
        closeMapping: jest.fn().mockResolvedValue({ success: true })
      }
    }

    return { startRun, endRun, discardRun, recStart, recStop, recStatus }
  }

  it('start-with-record: starts explicit ServiceRun and recording in one coordinated session without fallbackNotice', async () => {
    const api = installMockApi()
    const run = await startServiceSession({
      title: 'Sunday Morning',
      planId: null,
      startSource: 'EXPLICIT',
      record: true
    })

    expect(run?.id).toBe('run-1')
    expect(api.startRun).toHaveBeenCalledTimes(1)
    expect(api.recStart).toHaveBeenCalledTimes(1)
    expect(useServiceEventStore.getState().openRun?.status).toBe('ACTIVE')
    expect(useServiceEventStore.getState().fallbackNotice).toBeNull()
    expect(useServiceRecordingStore.getState().active).toBe(true)
  })

  it('start-then-record: starting recording with no active service starts parent service cleanly without fallback warning', async () => {
    const api = installMockApi()
    const started = await useServiceRecordingStore.getState().startRecording(true)

    expect(started).toBe(true)
    expect(api.startRun).toHaveBeenCalledWith(expect.objectContaining({ startSource: 'RECORDING' }))
    expect(useServiceEventStore.getState().openRun?.status).toBe('ACTIVE')
    expect(useServiceEventStore.getState().fallbackNotice).toBeNull()
    expect(useServiceRecordingStore.getState().active).toBe(true)
  })

  it('stop-record-keep-service: stopping recording mid-service stops recording while keeping ServiceRun ACTIVE', async () => {
    const api = installMockApi()
    await startServiceSession({
      title: 'Sunday Morning',
      planId: null,
      startSource: 'EXPLICIT',
      record: true
    })

    const stopped = await useServiceRecordingStore.getState().stopRecording()
    expect(stopped).not.toBeNull()
    expect(api.recStop).toHaveBeenCalledTimes(1)
    expect(api.endRun).not.toHaveBeenCalled()
    expect(useServiceRecordingStore.getState().active).toBe(false)
    expect(useServiceEventStore.getState().openRun?.status).toBe('ACTIVE')
  })

  it('end-service-stops-record: endServiceSession automatically stops active recording before ending the run', async () => {
    const callOrder: string[] = []
    const api = installMockApi({
      stopRecordingImpl: async () => {
        callOrder.push('recording.stop')
        return {
          success: true,
          data: { recordingId: 'rec-1', fileName: 'rec-1.wav', durationMs: 2000 }
        }
      }
    })
    api.endRun.mockImplementation(async (runId: string) => {
      callOrder.push('serviceEvents.endRun')
      return { success: true, data: makeRun({ id: runId, status: 'ENDED', endedAt: new Date() }) }
    })

    await startServiceSession({
      title: 'Sunday Morning',
      planId: null,
      startSource: 'EXPLICIT',
      record: true
    })

    const ended = await endServiceSession()
    expect(ended?.status).toBe('ENDED')
    expect(callOrder).toEqual(['recording.stop', 'serviceEvents.endRun'])
    expect(useServiceRecordingStore.getState().active).toBe(false)
    expect(useServiceEventStore.getState().openRun).toBeNull()
    expect(useServiceEventStore.getState().lastEndedRunId).toBe('run-1')
  })

  it('end-service-recording-stop-failure: still ends ServiceRun and reconciles recording state if recording.stop fails', async () => {
    const api = installMockApi({
      stopRecordingImpl: async () => ({
        success: false,
        error: { message: 'Disk busy' }
      }),
      recordingStatusImpl: async () => ({ success: true, data: { active: false } })
    })

    await startServiceSession({
      title: 'Sunday Morning',
      planId: null,
      startSource: 'EXPLICIT',
      record: true
    })

    const ended = await endServiceSession()
    expect(ended?.status).toBe('ENDED')
    expect(api.endRun).toHaveBeenCalledTimes(1)
    expect(useServiceRecordingStore.getState().active).toBe(false)
  })

  it('does not stop the current recording while discarding another interrupted run', async () => {
    const api = installMockApi({
      recordingStatusImpl: async () => ({
        success: true,
        data: { active: true, serviceRunId: 'run-1' }
      })
    })
    await useServiceRecordingStore.getState().startRecording(true)
    await discardServiceSession('older-run')
    expect(api.recStop).not.toHaveBeenCalled()
    expect(api.recStatus).not.toHaveBeenCalled()
  })

  it('discard-service-stops-record: discardServiceSession stops active recording before discarding run', async () => {
    const api = installMockApi()
    useServiceEventStore.setState({ openRun: makeRun({ status: 'INTERRUPTED' }) })
    useServiceRecordingStore.setState({ active: true })

    const discarded = await discardServiceSession()
    expect(discarded).toBe(true)
    expect(api.recStop).toHaveBeenCalledTimes(1)
    expect(api.discardRun).toHaveBeenCalledWith('run-1')
    expect(useServiceRecordingStore.getState().active).toBe(false)
    expect(useServiceEventStore.getState().openRun).toBeNull()
  })

  it('coalesces concurrent endServiceSession and stopRecording calls', async () => {
    const api = installMockApi()
    await startServiceSession({
      title: 'Sunday Morning',
      planId: null,
      startSource: 'EXPLICIT',
      record: true
    })

    const [e1, e2] = await Promise.all([endServiceSession(), endServiceSession()])
    expect(e1?.id).toBe('run-1')
    expect(e2?.id).toBe('run-1')
    expect(api.recStop).toHaveBeenCalledTimes(1)
    expect(api.endRun).toHaveBeenCalledTimes(1)
  })
})
