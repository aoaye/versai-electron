import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { wrapHandler } from '../wrapHandler'
import { getMainWindow } from '../../windowManager'
import {
  cancelDiarizationForRun,
  deleteDiarizationForRun,
  getCurrentDiarizationRun,
  getDiarizationSummary,
  listDiarizationClusters,
  listDiarizationTurns,
  regenerateDiarizationForRun
} from '../../speakerDiarization/speakerDiarizationHost'
import { listDiarizationRunsForService } from '../../../db/repositories/diarizationRepository'

function isOperatorSender(event: { sender: { id: number } }): boolean {
  const main = getMainWindow()
  return Boolean(main && !main.isDestroyed() && event.sender.id === main.webContents.id)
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

export function registerSpeakerDiarizationHandlers(): void {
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
}

/** IPC channel manifest exposed for Live-mutation invariant tests. */
export const SPEAKER_DIARIZATION_IPC_CHANNELS = [
  'speakerDiarization:getCurrent',
  'speakerDiarization:getSummary',
  'speakerDiarization:list',
  'speakerDiarization:listTurns',
  'speakerDiarization:listClusters',
  'speakerDiarization:regenerate',
  'speakerDiarization:cancel',
  'speakerDiarization:delete'
] as const
