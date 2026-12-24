import { getSpeakerPackStatus, installSpeakerPack } from '../../speakerDiarization/speakerPack'
import { app, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { wrapHandler } from '../wrapHandler'
import { getMainWindow } from '../../windowManager'
import {
  cancelDiarizationForRun,
  deleteDiarizationForRun,
  getCurrentDiarizationRun,
  voiceSplits,
  getDiarizationSummary,
  getRecordingPlaybackUri,
  listDiarizationClusters,
  listDiarizationTurns,
  regenerateDiarizationForRun,
  reviewerAssignTurnToCluster,
  reviewerCorrectBoundary,
  reviewerMergeClusters,
  reviewerMergeTurns,
  reviewerRelabelCluster,
  reviewerSplitClusterFromTurn,
  reviewerSplitTurn
} from '../../speakerDiarization/speakerDiarizationHost'
import { listDiarizationRunsForService } from '../../../db/repositories/diarizationRepository'

function isOperatorSender(event: IpcMainInvokeEvent): boolean {
  const main = getMainWindow()
  return Boolean(
    main &&
    !main.isDestroyed() &&
    event.sender === main.webContents &&
    event.senderFrame === main.webContents.mainFrame
  )
}

function unauthorized(): { success: false; error: { message: string } } {
  return { success: false, error: { message: 'Unauthorized' } }
}

const runIdSchema = z.tuple([z.string().min(1)])
const diarizationRunIdSchema = z.tuple([z.string().min(1)])
const listTurnsSchema = z.tuple([
  z.string().min(1),
  z
    .object({
      limit: z.number().int().positive().optional(),
      offset: z.number().int().nonnegative().optional()
    })
    .optional()
])

const splitTurnSchema = z.tuple([
  z
    .object({
      turnId: z.string().min(1),
      boundaryServiceUs: z.number().int(),
      firstHalfTranscriptSegmentIds: z.array(z.string().min(1)).optional(),
      notes: z.string().max(500).nullable().optional()
    })
    .strict()
])

const mergeTurnsSchema = z.tuple([
  z
    .object({
      turnIds: z.array(z.string().min(1)).min(2),
      speakerClusterId: z.string().min(1).nullable().optional(),
      notes: z.string().max(500).nullable().optional()
    })
    .strict()
])

const relabelClusterSchema = z.tuple([
  z
    .object({
      clusterId: z.string().min(1),
      label: z.string().min(1).max(64)
    })
    .strict()
])

const correctBoundarySchema = z.tuple([
  z
    .object({
      turnId: z.string().min(1),
      startServiceUs: z.number().int().optional(),
      endServiceUs: z.number().int().optional(),
      gapAfterUs: z.number().int().nullable().optional()
    })
    .strict()
])

const assignTurnClusterSchema = z.tuple([
  z
    .object({
      turnId: z.string().min(1),
      speakerClusterId: z.string().min(1).nullable(),
      notes: z.string().max(500).nullable().optional()
    })
    .strict()
])

export function registerSpeakerDiarizationHandlers(): void {
  app.once('will-quit', () => voiceSplits.invalidate())
  for (const [channel, operation] of [
    ['speakerDiarization:getPackStatus', getSpeakerPackStatus],
    ['speakerDiarization:installPack', installSpeakerPack]
  ] as const) {
    ipcMain.handle(channel, async (event, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(() => operation(app.getPath('userData')), z.tuple([]))(event, ...raw)
    })
  }

  ipcMain.handle(
    'speakerDiarization:getCurrent',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => getCurrentDiarizationRun(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerDiarization:getSummary',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => getDiarizationSummary(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerDiarization:list',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => listDiarizationRunsForService(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerDiarization:listTurns',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (diarizationRunId: string, options?: { limit?: number; offset?: number }) =>
          listDiarizationTurns(diarizationRunId, options),
        listTurnsSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerDiarization:listClusters',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (diarizationRunId: string) => listDiarizationClusters(diarizationRunId),
        diarizationRunIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerDiarization:regenerate',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => regenerateDiarizationForRun(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerDiarization:cancel',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (serviceRunId: string) => {
        return { cancelled: cancelDiarizationForRun(serviceRunId) }
      }, runIdSchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerDiarization:delete',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => deleteDiarizationForRun(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  // -------------------- Reviewer mutations (VRS-278) --------------------

  ipcMain.handle(
    'speakerDiarization:splitTurn',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (input: {
          turnId: string
          boundaryServiceUs: number
          firstHalfTranscriptSegmentIds?: string[]
          notes?: string | null
        }) => reviewerSplitTurn(input),
        splitTurnSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerDiarization:mergeTurns',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (input: {
          turnIds: string[]
          speakerClusterId?: string | null
          notes?: string | null
        }) => reviewerMergeTurns(input),
        mergeTurnsSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerDiarization:relabelCluster',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (input: { clusterId: string; label: string }) => reviewerRelabelCluster(input),
        relabelClusterSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerDiarization:correctBoundary',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (input: {
          turnId: string
          startServiceUs?: number
          endServiceUs?: number
          gapAfterUs?: number | null
        }) => reviewerCorrectBoundary(input),
        correctBoundarySchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerDiarization:assignTurnCluster',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (input: { turnId: string; speakerClusterId: string | null; notes?: string | null }) =>
          reviewerAssignTurnToCluster(input),
        assignTurnClusterSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerDiarization:getPlaybackUri',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => ({ uri: getRecordingPlaybackUri(serviceRunId) }),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerDiarization:mergeClusters',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (input: { sourceClusterId: string; targetClusterId: string }) =>
          reviewerMergeClusters(input),
        z.tuple([
          z
            .object({
              sourceClusterId: z.string().min(1).max(128),
              targetClusterId: z.string().min(1).max(128)
            })
            .strict()
        ])
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerDiarization:splitClusterFromTurn',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (input: { turnId: string; scope?: 'same_cluster' | 'all_following' }) =>
          reviewerSplitClusterFromTurn(input),
        z.tuple([
          z
            .object({
              turnId: z.string().min(1).max(128),
              scope: z.enum(['same_cluster', 'all_following']).optional()
            })
            .strict()
        ])
      )(event, ...raw)
    }
  )
  const id = z.string().min(1).max(128)
  const uuid = z.string().uuid()
  ipcMain.handle('speakerDiarization:previewVoiceSplit', (event, ...raw) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(
      (input) => voiceSplits.preview(input, () => isOperatorSender(event)),
      z.tuple([
        z
          .object({ requestId: uuid, serviceRunId: id, diarizationRunId: id, clusterId: id })
          .strict()
      ])
    )(event, ...raw)
  })
  ipcMain.handle('speakerDiarization:applyVoiceSplit', (event, ...raw) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(
      ({ previewId }) => voiceSplits.apply(previewId, () => isOperatorSender(event)),
      z.tuple([z.object({ previewId: uuid }).strict()])
    )(event, ...raw)
  })
  ipcMain.handle('speakerDiarization:cancelVoiceSplit', (event, ...raw) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(
      ({ requestId }) => voiceSplits.cancel(requestId),
      z.tuple([z.object({ requestId: uuid }).strict()])
    )(event, ...raw)
  })
}

/** IPC channel manifest exposed for Live-mutation invariant tests. */
export const SPEAKER_DIARIZATION_IPC_CHANNELS = [
  'speakerDiarization:previewVoiceSplit',
  'speakerDiarization:applyVoiceSplit',
  'speakerDiarization:cancelVoiceSplit',
  'speakerDiarization:getCurrent',
  'speakerDiarization:getSummary',
  'speakerDiarization:list',
  'speakerDiarization:listTurns',
  'speakerDiarization:listClusters',
  'speakerDiarization:regenerate',
  'speakerDiarization:cancel',
  'speakerDiarization:delete',
  'speakerDiarization:splitTurn',
  'speakerDiarization:mergeTurns',
  'speakerDiarization:relabelCluster',
  'speakerDiarization:correctBoundary',
  'speakerDiarization:assignTurnCluster',
  'speakerDiarization:mergeClusters',
  'speakerDiarization:splitClusterFromTurn',
  'speakerDiarization:getPlaybackUri'
] as const
