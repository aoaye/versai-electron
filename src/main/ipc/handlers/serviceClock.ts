import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { wrapHandler } from '../wrapHandler'
import { getMainWindow } from '../../windowManager'
import {
  CLOCK_SOURCE_KINDS,
  clockMappingSegmentInputSchema,
  type ClockSourceKind
} from '../../../shared/serviceClockMapping'
import * as clockMappingRepository from '../../../db/repositories/clockMappingRepository'
import {
  getServiceClockSnapshot,
  type ServiceClockSnapshot
} from '../../serviceEvents/serviceClock'

function isOperatorSender(event: { sender: { id: number } }): boolean {
  const main = getMainWindow()
  return Boolean(main && !main.isDestroyed() && event.sender.id === main.webContents.id)
}

function unauthorized(): { success: false; error: { message: string } } {
  return { success: false, error: { message: 'Unauthorized' } }
}

const listMappingsSchema = z.tuple([z.string().min(1)])

const appendMappingSchema = z.tuple([clockMappingSegmentInputSchema])

const closeMappingSchema = z.tuple([
  z.string().min(1),
  z.number().int().nonnegative(),
  z.union([z.date(), z.string(), z.number()]).optional()
])

function toDate(value: Date | string | number | undefined): Date | undefined {
  if (value === undefined) return undefined
  if (value instanceof Date) return value
  return new Date(value)
}

export function registerServiceClockHandlers(): void {
  ipcMain.handle('serviceClock:getSnapshot', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async (): Promise<ServiceClockSnapshot> => getServiceClockSnapshot())(event)
  })

  ipcMain.handle(
    'serviceClock:listMappings',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (runId: string) => {
        return clockMappingRepository.listByRun(runId)
      }, listMappingsSchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceClock:appendMapping',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (input) => {
        return clockMappingRepository.appendSegment(input)
      }, appendMappingSchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'serviceClock:closeMapping',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (segmentId: string, observationEndUs: number, closedAt?: Date | string | number) => {
          return clockMappingRepository.closeSegment(
            segmentId,
            observationEndUs,
            toDate(closedAt) ?? new Date()
          )
        },
        closeMappingSchema
      )(event, ...raw)
    }
  )
}

/** Re-export for tests that assert source-kind coverage. */
export const SERVICE_CLOCK_SOURCE_KINDS: readonly ClockSourceKind[] = CLOCK_SOURCE_KINDS
