import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { wrapHandler } from '../wrapHandler'
import { getMainWindow } from '../../windowManager'
import {
  appendTranscriptCorrectionInputSchema,
  parseTranscriptRetentionMode,
  startAnalysisRunInputSchema,
  type AnalysisRunStatus
} from '../../../shared/serviceTranscript'
import * as transcriptRepository from '../../../db/repositories/transcriptRepository'
import { getAppSettings } from '../../store'

function isOperatorSender(event: { sender: { id: number } }): boolean {
  const main = getMainWindow()
  return Boolean(main && !main.isDestroyed() && event.sender.id === main.webContents.id)
}

function unauthorized(): { success: false; error: { message: string } } {
  return { success: false, error: { message: 'Unauthorized' } }
}

function assertRetentionAllowsPrivateWrites(): void {
  const mode = parseTranscriptRetentionMode(getAppSettings().transcriptRetentionMode)
  if (mode === 'OFF') {
    throw new Error('Transcript retention is OFF; private transcript/analysis writes are disabled')
  }
}

const sessionIdSchema = z.tuple([z.string().min(1)])
const runIdSchema = z.tuple([z.string().min(1)])
const listSegmentsSchema = z.tuple([
  z.string().min(1),
  z
    .object({
      afterSequence: z.number().int().nonnegative().optional(),
      limit: z.number().int().positive().optional()
    })
    .optional()
])
const correctionSchema = z.tuple([appendTranscriptCorrectionInputSchema])
const startAnalysisSchema = z.tuple([startAnalysisRunInputSchema])
const completeAnalysisSchema = z.tuple([
  z.string().min(1),
  z.enum(['COMPLETE', 'SUPERSEDED', 'FAILED', 'CANCELLED']),
  z.string().nullable().optional()
])
const pruneSchema = z.tuple([
  z
    .object({
      retentionDays: z.number().int().nonnegative().optional(),
      maxBytes: z.number().int().nonnegative().optional()
    })
    .optional()
])

export function registerServiceTranscriptHandlers(): void {
  const operatorFrame = (event: IpcMainInvokeEvent): boolean => {
    const main = getMainWindow()
    return Boolean(
      main &&
      !main.isDestroyed() &&
      event.sender === main.webContents &&
      event.senderFrame &&
      event.senderFrame === main.webContents.mainFrame
    )
  }
  ipcMain.handle(
    'serviceTranscript:cleanUp',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!operatorFrame(event)) return unauthorized()
      return wrapHandler(
        async (runId: string, sessionId: string) => {
          const { cleanUpTranscript } = await import('../../structuredGeneration/archiveCleanup')
          if (!operatorFrame(event)) throw Error('Operator window closed.')
          return cleanUpTranscript(runId, sessionId, (done, total) => {
            if (!operatorFrame(event)) throw Error('Operator window closed.')
            event.sender.send('serviceTranscript:cleanupProgress', { sessionId, done, total })
          })
        },
        z.tuple([z.string().min(1).max(256), z.string().min(1).max(256)])
      )(event, ...raw)
    }
  )
  ipcMain.handle(
    'serviceTranscript:cancelCleanup',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!operatorFrame(event)) return unauthorized()
      return wrapHandler(async (sessionId: string) => {
        const { interruptCleanup } = await import('../../structuredGeneration/cleanupJob')
        interruptCleanup(sessionId)
      }, sessionIdSchema)(event, ...raw)
    }
  )
  ipcMain.handle(
    'serviceTranscript:getSessionForRun',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => transcriptRepository.getSessionForRun(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTranscript:listSegments',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (sessionId: string, options?: { afterSequence?: number; limit?: number }) =>
          transcriptRepository.listSegments(sessionId, options),
        listSegmentsSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTranscript:appendCorrection',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (input) => {
        assertRetentionAllowsPrivateWrites()
        return transcriptRepository.appendCorrection(input)
      }, correctionSchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTranscript:updateSegmentText',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (input: { segmentId: string; text: string }) => {
          const updated = await transcriptRepository.updateSegmentText(input.segmentId, input.text)
          try {
            const { enqueueArchiveIngest } = await import('../../serviceArchive/ipcFacade')
            await enqueueArchiveIngest({
              serviceRunId: updated.serviceRunId,
              sourceKey: 'transcript'
            })
          } catch {
            // Non-fatal: search index can be reconciled later.
          }
          return updated
        },
        z.tuple([
          z
            .object({
              segmentId: z.string().min(1).max(128),
              text: z.string().trim().min(1).max(10_000)
            })
            .strict()
        ])
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTranscript:replaceTextInSession',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (input: {
          sessionId: string
          find: string
          replace: string
          wholeWord?: boolean
        }) => {
          const result = await transcriptRepository.replaceTextInSession(input)
          if (result.updatedCount > 0 && result.serviceRunId) {
            try {
              const { enqueueArchiveIngest } = await import('../../serviceArchive/ipcFacade')
              await enqueueArchiveIngest({
                serviceRunId: result.serviceRunId,
                sourceKey: 'transcript'
              })
            } catch {
              // Non-fatal: search index can be reconciled later.
            }
          }
          return { updatedCount: result.updatedCount }
        },
        z.tuple([
          z
            .object({
              sessionId: z.string().min(1).max(128),
              find: z.string().trim().min(1).max(200),
              replace: z.string().trim().min(1).max(200),
              wholeWord: z.boolean().optional()
            })
            .strict()
        ])
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTranscript:startAnalysisRun',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (input) => {
        assertRetentionAllowsPrivateWrites()
        return transcriptRepository.startAnalysisRun(input)
      }, startAnalysisSchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTranscript:completeAnalysisRun',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (
          id: string,
          status: Exclude<AnalysisRunStatus, 'RUNNING'>,
          failureReason?: string | null
        ) => transcriptRepository.completeAnalysisRun(id, status, failureReason),
        completeAnalysisSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTranscript:listAnalysisRuns',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => transcriptRepository.listAnalysisRuns(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTranscript:exportSession',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (sessionId: string) => transcriptRepository.exportSession(sessionId),
        sessionIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTranscript:deleteForRun',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => transcriptRepository.deleteTranscriptForRun(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceTranscript:pruneSaveLocal',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (options?: { retentionDays?: number; maxBytes?: number }) => {
        const settings = getAppSettings()
        const retentionDays =
          options?.retentionDays ??
          (typeof settings.transcriptRetentionDays === 'number'
            ? Math.max(0, settings.transcriptRetentionDays)
            : 30)
        const maxBytes =
          options?.maxBytes ??
          (typeof settings.transcriptRetentionMaxMb === 'number'
            ? Math.max(0, settings.transcriptRetentionMaxMb) * 1024 * 1024
            : 100 * 1024 * 1024)
        return transcriptRepository.pruneSaveLocalTranscripts({ retentionDays, maxBytes })
      }, pruneSchema)(event, ...raw)
    }
  )
}
