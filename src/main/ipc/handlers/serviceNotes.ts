import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { wrapHandler } from '../wrapHandler'
import { getMainWindow } from '../../windowManager'
import {
  appendNoteOverrideInputSchema,
  NOTE_OVERRIDE_KINDS,
  type BuildNotesResult
} from '../../../shared/serviceUnderstanding/notes'
import * as serviceNotesRepository from '../../../db/repositories/serviceNotesRepository'
import {
  cancelNotesForRun,
  liveProvisionalEnabled,
  regenerateNotesSectionForRun
} from '../../serviceUnderstanding/serviceNotesHost'
import { generateSlmServiceReview } from '../../serviceReview/slmReviewGenerator'

function isOperatorSender(event: { sender: { id: number } }): boolean {
  const main = getMainWindow()
  return Boolean(main && !main.isDestroyed() && event.sender.id === main.webContents.id)
}

function unauthorized(): { success: false; error: { message: string } } {
  return { success: false, error: { message: 'Unauthorized' } }
}

const runIdSchema = z.tuple([z.string().min(1)])
const regenerateSchema = z.tuple([z.string().min(1), z.array(z.string().min(1))])
const revertSchema = z.tuple([z.string().min(1), z.number().int().positive()])
const appendOverrideSchema = z.tuple([appendNoteOverrideInputSchema])

export function registerServiceNotesHandlers(): void {
  if (liveProvisionalEnabled) {
    throw new Error(
      'liveProvisionalEnabled must remain false while VRS-227 liveProvisional gate is BLOCKED'
    )
  }

  ipcMain.handle(
    'serviceNotes:getCurrent',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => serviceNotesRepository.getCurrentNotes(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceNotes:getAccepted',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => serviceNotesRepository.getAcceptedNotes(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle('serviceNotes:accept', async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(
      async (serviceRunId: string) => serviceNotesRepository.acceptNotes(serviceRunId),
      runIdSchema
    )(event, ...raw)
  })

  ipcMain.handle(
    'serviceNotes:appendOverride',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (input) => {
        const { serviceRunId, ...override } = input
        return serviceNotesRepository.appendNoteOverride(serviceRunId, override)
      }, appendOverrideSchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceNotes:regenerateSection',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string, sectionIds: string[]): Promise<BuildNotesResult> =>
          regenerateNotesSectionForRun(serviceRunId, sectionIds),
        regenerateSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle('serviceNotes:revert', async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(
      async (serviceRunId: string, version: number) =>
        serviceNotesRepository.revertToVersion(serviceRunId, version),
      revertSchema
    )(event, ...raw)
  })

  ipcMain.handle(
    'serviceNotes:exportMarkdown',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => serviceNotesRepository.exportMarkdown(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceNotes:exportJson',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => serviceNotesRepository.exportJson(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle('serviceNotes:cancel', async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async (serviceRunId: string) => {
      return { cancelled: cancelNotesForRun(serviceRunId) }
    }, runIdSchema)(event, ...raw)
  })

  ipcMain.handle(
    'serviceNotes:generateSlmReview',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string, options?: { highlights?: string[] }) =>
          generateSlmServiceReview(serviceRunId, options),
        z.tuple([
          z.string().min(1),
          z.object({ highlights: z.array(z.string().max(1000)).max(200).optional() }).optional()
        ])
      )(event, ...raw)
    }
  )
}

export const SERVICE_NOTES_IPC_CHANNELS = [
  'serviceNotes:getCurrent',
  'serviceNotes:getAccepted',
  'serviceNotes:accept',
  'serviceNotes:appendOverride',
  'serviceNotes:regenerateSection',
  'serviceNotes:revert',
  'serviceNotes:exportMarkdown',
  'serviceNotes:exportJson',
  'serviceNotes:cancel',
  'serviceNotes:generateSlmReview'
] as const

export const SERVICE_NOTES_OVERRIDE_KINDS = NOTE_OVERRIDE_KINDS
