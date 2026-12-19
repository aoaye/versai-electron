import type { ServiceRun, StartServiceRunInput } from '../../../shared/serviceEvents'
import { useServiceEventStore } from '../stores/serviceEventStore'
import { useServiceRecordingStore } from '../stores/serviceRecordingStore'

const STOP_RECORDING_TIMEOUT_MS = 5000

let endInFlightPromise: Promise<ServiceRun | null> | null = null
let discardInFlightPromise: Promise<boolean> | null = null

function recordingBelongsToRun(runId?: string): boolean {
  const { active, status } = useServiceRecordingStore.getState()
  return Boolean(
    (active || status?.active) && (!runId || !status?.serviceRunId || status.serviceRunId === runId)
  )
}

async function stopActiveRecordingBestEffort(runId?: string): Promise<void> {
  const recStore = useServiceRecordingStore.getState()
  if (!recordingBelongsToRun(runId)) return
  let timer: ReturnType<typeof setTimeout> | null = null
  try {
    await Promise.race([
      recStore.stopRecording(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), STOP_RECORDING_TIMEOUT_MS)
      })
    ])
  } catch {
    // Proceed to end/discard the parent service run; main-process IPC also stops recording.
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * Start a Service Session and optionally initiate Audio Recording as a
 * coordinated sub-function of that session (CLN-20).
 */
export async function startServiceSession(
  input: StartServiceRunInput & { record?: boolean }
): Promise<ServiceRun | null> {
  const { record, ...runInput } = input
  const run = await useServiceEventStore.getState().startRun(runInput)
  if (!run) return null
  if (record) {
    await useServiceRecordingStore.getState().startRecording(true)
  }
  return run
}

/**
 * End the active Service Session, automatically stopping and finalizing any
 * active audio recording attached to it so recording never outlives its run.
 */
export async function endServiceSession(runId?: string): Promise<ServiceRun | null> {
  if (endInFlightPromise) return endInFlightPromise
  endInFlightPromise = (async () => {
    try {
      await stopActiveRecordingBestEffort(runId)
      const ended = await useServiceEventStore.getState().endRun(runId)
      if (ended && recordingBelongsToRun(runId)) {
        await useServiceRecordingStore.getState().hydrateStatus()
      }
      return ended
    } finally {
      endInFlightPromise = null
    }
  })()
  return endInFlightPromise
}

/**
 * Discard an interrupted Service Session, ensuring any active recording for
 * that run is stopped and cleaned up beforehand.
 */
export async function discardServiceSession(runId?: string): Promise<boolean> {
  if (discardInFlightPromise) return discardInFlightPromise
  discardInFlightPromise = (async () => {
    try {
      await stopActiveRecordingBestEffort(runId)
      const discarded = await useServiceEventStore.getState().discardRun(runId)
      if (discarded && recordingBelongsToRun(runId)) {
        await useServiceRecordingStore.getState().hydrateStatus()
      }
      return discarded
    } finally {
      discardInFlightPromise = null
    }
  })()
  return discardInFlightPromise
}
