import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { wrapHandler } from '../wrapHandler'
import { getMainWindow } from '../../windowManager'
import {
  SERVICE_EVENT_TYPES,
  parseServiceEventPayload,
  type ServiceEventInput,
  type ServiceEventType,
  type StartServiceRunInput
} from '../../../shared/serviceEvents'
import * as serviceEventRepository from '../../../db/repositories/serviceEventRepository'
import { feedLyricTrackingFactual, stopLyricTracking } from '../../lyricTracking/lyricTrackingHost'
import {
  feedPhaseRecognitionFactual,
  flushPhaseRecognitionPersists,
  stopPhaseRecognition
} from '../../serviceUnderstanding/phaseRecognitionHost'
import {
  flushTimelineBuilds,
  scheduleTimelineBuildForRun
} from '../../serviceUnderstanding/timelineHost'
import {
  flushPlanActualAlignments,
  schedulePlanActualAlignmentForRun
} from '../../serviceUnderstanding/planActualAlignmentHost'
import {
  flushTopicDetections,
  scheduleTopicDetectionForRun
} from '../../serviceUnderstanding/topicDetectionHost'
import {
  flushFactExtractions,
  scheduleFactExtractionForRun
} from '../../serviceUnderstanding/serviceFactsHost'
import { flushNotes, scheduleNotesForRun } from '../../serviceUnderstanding/serviceNotesHost'
import {
  flushDiarization,
  scheduleDiarizationForRun
} from '../../speakerDiarization/speakerDiarizationHost'
import { planSnapshotItemInputSchema } from '../../../shared/serviceUnderstanding/planActual'
import {
  onStructuredGenerationServiceRunEnded,
  onStructuredGenerationServiceRunStarted
} from './structuredGeneration'
import {
  clearSessionTranscriptRetentionOverride,
  getEffectiveTranscriptRetentionMode,
  setSessionTranscriptRetentionOverride
} from '../../transcription/sessionRetentionOverride'
import {
  bindRunCapabilityFreeze,
  releaseRunCapabilityFreeze
} from '../../entitlements/runCapabilityFreeze'
import { isCapabilityAllowedForLiveSession } from '../../entitlements/capabilityGate'
import { getNdiOutputService } from '../../ndi/ndiOutputService'
import { NDI_INTEGRATION_CAPABILITY } from '../../../shared/ndi'

function syncNdiAfterFreezeRelease(): void {
  try {
    getNdiOutputService().setCapability(
      isCapabilityAllowedForLiveSession(NDI_INTEGRATION_CAPABILITY)
    )
  } catch {
    // NDI may be unavailable in tests.
  }
}

function isOperatorSender(event: { sender: { id: number } }): boolean {
  const main = getMainWindow()
  return Boolean(main && !main.isDestroyed() && event.sender.id === main.webContents.id)
}

async function stopActiveRecordingForRun(runId: string, context: string): Promise<void> {
  try {
    const { getRecordingStatus, stopRecordingAsync } =
      await import('../../recording/recordingService')
    const recStatus = getRecordingStatus()
    if (recStatus.active && recStatus.serviceRunId === runId) {
      await stopRecordingAsync()
    }
  } catch (err) {
    console.warn(`[recording] auto-stop on ${context} failed`, err)
  }
}

function unauthorized(): { success: false; error: { message: string } } {
  return { success: false, error: { message: 'Unauthorized' } }
}

const startSourceSchema = z.enum(['EXPLICIT', 'FIRST_LIVE', 'RECORDING', 'TRANSCRIPTION'])

const startRunSchema = z.tuple([
  z.object({
    title: z.string().min(1),
    planId: z.string().nullable().optional(),
    startSource: startSourceSchema,
    startedAt: z.union([z.date(), z.string(), z.number()]).optional(),
    preflight: z
      .object({
        completed: z.boolean(),
        acknowledgedWarningIds: z.array(z.string()).optional()
      })
      .optional(),
    planSnapshot: z
      .object({
        planId: z.string().min(1).nullable().optional(),
        items: z.array(planSnapshotItemInputSchema)
      })
      .optional(),
    transcriptRetentionMode: z.enum(['OFF', 'SESSION_ONLY', 'SAVE_LOCAL']).optional()
  })
])

const endRunSchema = z.tuple([
  z.string().min(1),
  z.union([z.date(), z.string(), z.number()]).optional()
])

const discardRunSchema = z.tuple([z.string().min(1)])

const eventInputSchema = z.object({
  eventType: z.enum(SERVICE_EVENT_TYPES as unknown as [ServiceEventType, ...ServiceEventType[]]),
  dataLevel: z.enum(['FACTUAL', 'INTERPRETED', 'SYNTHESIZED']).optional(),
  source: z.enum(['OPERATOR', 'SYSTEM', 'FALLBACK']),
  startMs: z.number().int().nonnegative().optional(),
  endMs: z.number().int().nonnegative().nullable().optional(),
  observedAt: z.union([z.date(), z.string(), z.number()]).optional(),
  confidence: z.number().nullable().optional(),
  payload: z.unknown(),
  parentEventId: z.string().nullable().optional(),
  supersedesEventId: z.string().nullable().optional()
})

const appendSchema = z.tuple([z.string().min(1), eventInputSchema])
const appendBatchSchema = z.tuple([z.string().min(1), z.array(eventInputSchema).min(1)])
const listSchema = z.tuple([
  z.string().min(1),
  z
    .object({
      afterSequence: z.number().int().nonnegative().optional(),
      limit: z.number().int().positive().optional()
    })
    .optional()
])

function toDate(value: Date | string | number | undefined): Date | undefined {
  if (value === undefined) return undefined
  if (value instanceof Date) return value
  return new Date(value)
}

function normalizeEventInput(raw: z.infer<typeof eventInputSchema>): ServiceEventInput {
  const eventType = raw.eventType
  if (raw.dataLevel === 'INTERPRETED' || raw.dataLevel === 'SYNTHESIZED') {
    throw new Error('INTERPRETED/SYNTHESIZED events cannot be appended via IPC')
  }
  if (
    eventType === 'LYRIC_TRACKER_STATE_CHANGED' ||
    eventType === 'SONG_POSITION_INFERRED' ||
    eventType === 'SERVICE_PHASE_CHANGED'
  ) {
    throw new Error('Interpreted event types cannot be appended via IPC')
  }
  const payload = parseServiceEventPayload(eventType, raw.payload)
  return {
    eventType,
    dataLevel: raw.dataLevel,
    source: raw.source,
    startMs: raw.startMs,
    endMs: raw.endMs,
    observedAt: toDate(raw.observedAt),
    confidence: raw.confidence,
    payload,
    parentEventId: raw.parentEventId,
    supersedesEventId: raw.supersedesEventId
  }
}

export function registerServiceEventsHandlers(): void {
  ipcMain.handle('serviceEvents:startRun', async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async (input) => {
      const startedAt = toDate(input.startedAt as Date | string | number | undefined)
      const body: StartServiceRunInput = {
        title: input.title,
        planId: input.planId,
        startSource: input.startSource,
        startedAt,
        preflight: input.preflight,
        planSnapshot: input.planSnapshot
      }
      const run = await serviceEventRepository.startRun(body)
      if (input.transcriptRetentionMode) {
        setSessionTranscriptRetentionOverride(run.id, input.transcriptRetentionMode)
      }
      const capabilitySnapshot = bindRunCapabilityFreeze(run, {
        preflight: input.preflight
      })
      onStructuredGenerationServiceRunStarted()
      // Repository inserts SERVICE_STARTED — feed phase host (mirrors append path).
      const bootstrap = await serviceEventRepository.list(run.id, { limit: 8 })
      feedPhaseRecognitionFactual(bootstrap)
      return { ...run, capabilitySnapshot }
    }, startRunSchema)(event, ...raw)
  })

  ipcMain.handle('serviceEvents:endRun', async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async (runId: string, endedAt?: Date | string | number) => {
      const ended = await serviceEventRepository.endRun(runId, toDate(endedAt), {
        afterServiceEndedWhileActive: async (endedEvent) => {
          feedPhaseRecognitionFactual([endedEvent])
          await flushPhaseRecognitionPersists()
        }
      })
      releaseRunCapabilityFreeze()
      onStructuredGenerationServiceRunEnded()
      syncNdiAfterFreezeRelease()
      stopLyricTracking('service_ended')
      stopPhaseRecognition('service_ended', runId)
      let retentionMode: 'OFF' | 'SESSION_ONLY' | 'SAVE_LOCAL' = 'OFF'
      try {
        const { getSessionForRun } = await import('../../../db/repositories/transcriptRepository')
        const session = await getSessionForRun(runId)
        retentionMode = session?.retentionMode ?? getEffectiveTranscriptRetentionMode(runId)
      } catch {
        // Default OFF
      }
      // Finalize any active recording for this run before scheduling diarization.
      await stopActiveRecordingForRun(runId, 'endRun')
      scheduleTimelineBuildForRun(runId)
      await flushTimelineBuilds()
      schedulePlanActualAlignmentForRun(runId)
      await flushPlanActualAlignments()
      if (retentionMode !== 'SESSION_ONLY') {
        scheduleTopicDetectionForRun(runId)
        await flushTopicDetections()
        scheduleFactExtractionForRun(runId)
        await flushFactExtractions()
        scheduleNotesForRun(runId)
        await flushNotes()
        // VRS-276: post-service diarization runs AFTER notes and BEFORE the
        // SAVE_LOCAL prune so retention purges can also cascade diarization.
        scheduleDiarizationForRun(runId)
        await flushDiarization()
      }
      clearSessionTranscriptRetentionOverride(runId)
      try {
        const { archiveService } = await import('../../../shared/serviceArchive/policy')
        const { upsertArchivedService } =
          await import('../../../db/repositories/serviceArchiveRepository')
        const { enqueueArchiveIngest } = await import('../../serviceArchive/ipcFacade')
        await upsertArchivedService(archiveService({ serviceRunId: runId, retentionMode }))
        await enqueueArchiveIngest({ serviceRunId: runId, sourceKey: 'transcript' })
        await enqueueArchiveIngest({ serviceRunId: runId, sourceKey: 'facts' })
        await enqueueArchiveIngest({ serviceRunId: runId, sourceKey: 'notes' })
      } catch (err) {
        console.warn('[service-archive] auto-archive on endRun failed', err)
      }
      try {
        const { runTranscriptRetentionFromSettings } =
          await import('../../transcription/transcriptRetention')
        await runTranscriptRetentionFromSettings()
      } catch (err) {
        console.warn('[transcript-persist] SAVE_LOCAL prune after endRun failed', err)
      }
      return ended
    }, endRunSchema)(event, ...raw)
  })

  ipcMain.handle(
    'serviceEvents:discardRun',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (runId) => {
        await stopActiveRecordingForRun(runId, 'discardRun')
        clearSessionTranscriptRetentionOverride(runId)
        await serviceEventRepository.discardRun(runId)
        releaseRunCapabilityFreeze()
        syncNdiAfterFreezeRelease()
        stopLyricTracking('run_discarded')
        stopPhaseRecognition('run_discarded', runId)
      }, discardRunSchema)(event, ...raw)
    }
  )

  ipcMain.handle('serviceEvents:append', async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async (runId, eventInput) => {
      const stored = await serviceEventRepository.append(runId, normalizeEventInput(eventInput))
      feedLyricTrackingFactual([stored])
      feedPhaseRecognitionFactual([stored])
      return stored
    }, appendSchema)(event, ...raw)
  })

  ipcMain.handle(
    'serviceEvents:appendBatch',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (runId, events) => {
        const stored = await serviceEventRepository.appendBatch(
          runId,
          events.map((e) => normalizeEventInput(e))
        )
        feedLyricTrackingFactual(stored)
        feedPhaseRecognitionFactual(stored)
        return stored
      }, appendBatchSchema)(event, ...raw)
    }
  )

  ipcMain.handle('serviceEvents:getOpenRun', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => serviceEventRepository.getOpenRun())(event)
  })

  ipcMain.handle('serviceEvents:list', async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(
      async (runId: string, options?: { afterSequence?: number; limit?: number }) => {
        return serviceEventRepository.list(runId, options ?? {})
      },
      listSchema
    )(event, ...raw)
  })
}
