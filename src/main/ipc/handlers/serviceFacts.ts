import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { wrapHandler } from '../wrapHandler'
import { getMainWindow } from '../../windowManager'
import {
  appendFactOverrideInputSchema,
  FACT_OVERRIDE_KINDS,
  type BuildFactsResult
} from '../../../shared/serviceUnderstanding/facts'
import * as serviceFactsRepository from '../../../db/repositories/serviceFactsRepository'
import {
  cancelFactExtractionForRun,
  liveProvisionalEnabled,
  regenerateFactsForRun
} from '../../serviceUnderstanding/serviceFactsHost'

function isOperatorSender(event: { sender: { id: number } }): boolean {
  const main = getMainWindow()
  return Boolean(main && !main.isDestroyed() && event.sender.id === main.webContents.id)
}

function unauthorized(): { success: false; error: { message: string } } {
  return { success: false, error: { message: 'Unauthorized' } }
}

const runIdSchema = z.tuple([z.string().min(1)])
const versionIdSchema = z.tuple([z.string().min(1)])
const listOccurrencesSchema = z.tuple([
  z.string().min(1),
  z
    .object({
      afterSequence: z.number().int().nonnegative().optional(),
      limit: z.number().int().positive().optional()
    })
    .optional()
])
const appendOverrideSchema = z.tuple([appendFactOverrideInputSchema])

export function registerServiceFactsHandlers(): void {
  if (liveProvisionalEnabled) {
    throw new Error(
      'liveProvisionalEnabled must remain false while VRS-227 liveProvisional gate is BLOCKED'
    )
  }

  ipcMain.handle(
    'serviceFacts:getCurrent',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => serviceFactsRepository.getCurrentFactVersion(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceFacts:listOccurrences',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (factVersionId: string, options?: { afterSequence?: number; limit?: number }) =>
          serviceFactsRepository.listFactOccurrences(factVersionId, options),
        listOccurrencesSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceFacts:getSummary',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => serviceFactsRepository.getFactSummary(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceFacts:listOverrides',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => serviceFactsRepository.listFactOverrides(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceFacts:listConflicts',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (factVersionId: string) => serviceFactsRepository.listFactConflicts(factVersionId),
        versionIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceFacts:appendOverride',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (input) => {
        const { serviceRunId, ...override } = input
        return serviceFactsRepository.appendFactOverride(serviceRunId, override)
      }, appendOverrideSchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceFacts:regenerate',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string): Promise<BuildFactsResult> =>
          regenerateFactsForRun(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle('serviceFacts:cancel', async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async (serviceRunId: string) => {
      return { cancelled: cancelFactExtractionForRun(serviceRunId) }
    }, runIdSchema)(event, ...raw)
  })
}

/** Exported for Live-mutation invariant tests — facts IPC must stay read/correct-only. */
export const SERVICE_FACTS_IPC_CHANNELS = [
  'serviceFacts:getCurrent',
  'serviceFacts:listOccurrences',
  'serviceFacts:getSummary',
  'serviceFacts:listOverrides',
  'serviceFacts:listConflicts',
  'serviceFacts:appendOverride',
  'serviceFacts:regenerate',
  'serviceFacts:cancel'
] as const

export const SERVICE_FACTS_OVERRIDE_KINDS = FACT_OVERRIDE_KINDS
