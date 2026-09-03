import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { wrapHandler } from '../wrapHandler'
import { getMainWindow } from '../../windowManager'
import { parseTranscriptRetentionMode } from '../../../shared/serviceTranscript'
import {
  appendTopicOverrideInputSchema,
  TOPIC_OVERRIDE_KINDS,
  type BuildTopicsResult
} from '../../../shared/serviceUnderstanding/topic'
import * as topicDetectionRepository from '../../../db/repositories/topicDetectionRepository'
import {
  cancelTopicDetectionForRun,
  liveProvisionalEnabled
} from '../../serviceUnderstanding/topicDetectionHost'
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
const listOccurrencesSchema = z.tuple([
  z.string().min(1),
  z
    .object({
      afterSequence: z.number().int().nonnegative().optional(),
      limit: z.number().int().positive().optional()
    })
    .optional()
])
const appendOverrideSchema = z.tuple([appendTopicOverrideInputSchema])

export function registerServiceTopicDetectionHandlers(): void {
  // Compile-time + runtime guard: live provisional must stay off.
  if (liveProvisionalEnabled) {
    throw new Error('liveProvisionalEnabled must remain false until VRS-227')
  }

  ipcMain.handle(
    'serviceTopicDetection:getCurrent',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) =>
          topicDetectionRepository.getCurrentTopicDetectionVersion(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTopicDetection:listOccurrences',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (topicVersionId: string, options?: { afterSequence?: number; limit?: number }) =>
          topicDetectionRepository.listTopicOccurrences(topicVersionId, options),
        listOccurrencesSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTopicDetection:getSummary',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => topicDetectionRepository.getTopicSummary(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTopicDetection:listOverrides',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => topicDetectionRepository.listTopicOverrides(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTopicDetection:listConflicts',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (topicVersionId: string) =>
          topicDetectionRepository.listTopicConflicts(topicVersionId),
        versionIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTopicDetection:appendOverride',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (input) => {
        const { serviceRunId, ...override } = input
        return topicDetectionRepository.appendTopicOverride(serviceRunId, override)
      }, appendOverrideSchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTopicDetection:regenerate',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string): Promise<BuildTopicsResult> =>
          topicDetectionRepository.regenerateTopics(serviceRunId, {
            recordAnalysisRun: retentionAllowsAnalysisRun()
          }),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTopicDetection:cancel',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (serviceRunId: string) => {
        return { cancelled: cancelTopicDetectionForRun(serviceRunId) }
      }, runIdSchema)(event, ...raw)
    }
  )
}

/** Exported for Live-mutation invariant tests — topic IPC must stay read/correct-only. */
export const SERVICE_TOPIC_DETECTION_IPC_CHANNELS = [
  'serviceTopicDetection:getCurrent',
  'serviceTopicDetection:listOccurrences',
  'serviceTopicDetection:getSummary',
  'serviceTopicDetection:listOverrides',
  'serviceTopicDetection:listConflicts',
  'serviceTopicDetection:appendOverride',
  'serviceTopicDetection:regenerate',
  'serviceTopicDetection:cancel'
] as const

export const SERVICE_TOPIC_DETECTION_OVERRIDE_KINDS = TOPIC_OVERRIDE_KINDS
