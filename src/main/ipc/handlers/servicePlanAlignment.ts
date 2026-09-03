import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { wrapHandler } from '../wrapHandler'
import { getMainWindow } from '../../windowManager'
import { parseTranscriptRetentionMode } from '../../../shared/serviceTranscript'
import {
  appendAlignmentOverrideInputSchema,
  ALIGNMENT_OVERRIDE_KINDS,
  type BuildAlignmentResult
} from '../../../shared/serviceUnderstanding/planActual'
import * as planActualAlignmentRepository from '../../../db/repositories/planActualAlignmentRepository'
import { getAppSettings } from '../../store'

function isOperatorSender(event: { sender: { id: number } }): boolean {
  const main = getMainWindow()
  return Boolean(main && !main.isDestroyed() && event.sender.id === main.webContents.id)
}

function unauthorized(): { success: false; error: { message: string } } {
  return { success: false, error: { message: 'Unauthorized' } }
}

function retentionAllowsAnalysisRun(): boolean {
  const mode = parseTranscriptRetentionMode(getAppSettings().transcriptRetentionMode)
  return mode === 'SESSION_ONLY' || mode === 'SAVE_LOCAL'
}

const runIdSchema = z.tuple([z.string().min(1)])
const versionIdSchema = z.tuple([z.string().min(1)])
const listPairsSchema = z.tuple([
  z.string().min(1),
  z
    .object({
      afterSequence: z.number().int().nonnegative().optional(),
      limit: z.number().int().positive().optional()
    })
    .optional()
])
const appendOverrideSchema = z.tuple([appendAlignmentOverrideInputSchema])

export function registerServicePlanAlignmentHandlers(): void {
  ipcMain.handle(
    'servicePlanAlignment:getPlanSnapshot',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => planActualAlignmentRepository.getPlanSnapshot(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'servicePlanAlignment:getCurrent',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) =>
          planActualAlignmentRepository.getCurrentAlignmentVersion(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'servicePlanAlignment:listPairs',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (alignmentVersionId: string, options?: { afterSequence?: number; limit?: number }) =>
          planActualAlignmentRepository.listAlignmentPairs(alignmentVersionId, options),
        listPairsSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'servicePlanAlignment:getSummary',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) =>
          planActualAlignmentRepository.getAlignmentSummary(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'servicePlanAlignment:listOverrides',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) =>
          planActualAlignmentRepository.listAlignmentOverrides(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'servicePlanAlignment:listConflicts',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (alignmentVersionId: string) =>
          planActualAlignmentRepository.listAlignmentConflicts(alignmentVersionId),
        versionIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'servicePlanAlignment:appendOverride',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (input) => {
        const { serviceRunId, ...override } = input
        return planActualAlignmentRepository.appendAlignmentOverride(serviceRunId, override)
      }, appendOverrideSchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'servicePlanAlignment:regenerate',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string): Promise<BuildAlignmentResult> =>
          planActualAlignmentRepository.regenerateAlignment(serviceRunId, {
            recordAnalysisRun: retentionAllowsAnalysisRun()
          }),
        runIdSchema
      )(event, ...raw)
    }
  )
}

/** Exported for Live-mutation invariant tests — alignment IPC must stay read/correct-only. */
export const SERVICE_PLAN_ALIGNMENT_IPC_CHANNELS = [
  'servicePlanAlignment:getPlanSnapshot',
  'servicePlanAlignment:getCurrent',
  'servicePlanAlignment:listPairs',
  'servicePlanAlignment:getSummary',
  'servicePlanAlignment:listOverrides',
  'servicePlanAlignment:listConflicts',
  'servicePlanAlignment:appendOverride',
  'servicePlanAlignment:regenerate'
] as const

export const SERVICE_PLAN_ALIGNMENT_OVERRIDE_KINDS = ALIGNMENT_OVERRIDE_KINDS
