import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { wrapHandler } from '../wrapHandler'
import { getMainWindow } from '../../windowManager'
import { parseTranscriptRetentionMode } from '../../../shared/serviceTranscript'
import {
  appendTimelineOverrideInputSchema,
  TIMELINE_OVERRIDE_KINDS,
  type BuildTimelineResult
} from '../../../shared/serviceUnderstanding/timeline'
import * as serviceTimelineRepository from '../../../db/repositories/serviceTimelineRepository'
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
const listSegmentsSchema = z.tuple([
  z.string().min(1),
  z
    .object({
      afterSequence: z.number().int().nonnegative().optional(),
      limit: z.number().int().positive().optional()
    })
    .optional()
])
const appendOverrideSchema = z.tuple([appendTimelineOverrideInputSchema])

export function registerServiceTimelineHandlers(): void {
  ipcMain.handle(
    'serviceTimeline:getCurrent',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) =>
          serviceTimelineRepository.getCurrentTimelineVersion(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTimeline:listSegments',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (timelineVersionId: string, options?: { afterSequence?: number; limit?: number }) =>
          serviceTimelineRepository.listTimelineSegments(timelineVersionId, options),
        listSegmentsSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTimeline:getSummary',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => serviceTimelineRepository.getTimelineSummary(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTimeline:listOverrides',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) =>
          serviceTimelineRepository.listTimelineOverrides(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTimeline:listConflicts',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (timelineVersionId: string) =>
          serviceTimelineRepository.listTimelineConflicts(timelineVersionId),
        versionIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTimeline:appendOverride',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (input) => {
        const { serviceRunId, ...override } = input
        return serviceTimelineRepository.appendOverride(serviceRunId, override)
      }, appendOverrideSchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTimeline:regenerate',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string): Promise<BuildTimelineResult> =>
          serviceTimelineRepository.regenerateTimeline(serviceRunId, {
            recordAnalysisRun: retentionAllowsAnalysisRun()
          }),
        runIdSchema
      )(event, ...raw)
    }
  )
}

/** Exported for Live-mutation invariant tests — timeline IPC must stay read/correct-only. */
export const SERVICE_TIMELINE_IPC_CHANNELS = [
  'serviceTimeline:getCurrent',
  'serviceTimeline:listSegments',
  'serviceTimeline:getSummary',
  'serviceTimeline:listOverrides',
  'serviceTimeline:listConflicts',
  'serviceTimeline:appendOverride',
  'serviceTimeline:regenerate'
] as const

/** Override kinds exposed via IPC — must match shared contract. */
export const SERVICE_TIMELINE_OVERRIDE_KINDS = TIMELINE_OVERRIDE_KINDS
