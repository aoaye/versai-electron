import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { wrapHandler } from '../wrapHandler'
import {
  applyStageRuntimeCountdown,
  applyStageRuntimeMessage,
  getStageRuntimeSnapshot,
  isOperatorWebContents
} from '../../stageRuntime/stageRuntimeService'
import type { StageCountdownCommand } from '../../../shared/stageTimers'
import type { StageMessageCommand } from '../../../shared/stageMessages'

function unauthorized(): { success: false; error: { message: string } } {
  return { success: false, error: { message: 'Unauthorized' } }
}

const countdownCommandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('start'),
    durationSec: z.number().optional(),
    label: z.string().optional()
  }),
  z.object({ type: z.literal('pause') }),
  z.object({ type: z.literal('resume') }),
  z.object({ type: z.literal('add'), seconds: z.number() }),
  z.object({ type: z.literal('subtract'), seconds: z.number() }),
  z.object({ type: z.literal('reset') }),
  z.object({ type: z.literal('clear') })
])

const messageCommandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('post'),
    text: z.string(),
    targetProfileIds: z.union([z.literal('all'), z.array(z.string().min(1))]),
    expiresInSec: z.number().optional()
  }),
  z.object({ type: z.literal('clear') }),
  z.object({ type: z.literal('clear_expired') })
])

export function registerStageRuntimeHandlers(): void {
  ipcMain.handle('stageRuntime:getSnapshot', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorWebContents(event.sender)) return unauthorized()
    return wrapHandler(async () => getStageRuntimeSnapshot())(event)
  })

  ipcMain.handle(
    'stageRuntime:applyCountdown',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorWebContents(event.sender)) return unauthorized()
      return wrapHandler(
        async (command: StageCountdownCommand) => {
          return applyStageRuntimeCountdown(command)
        },
        z.tuple([countdownCommandSchema])
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'stageRuntime:applyMessage',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorWebContents(event.sender)) return unauthorized()
      return wrapHandler(
        async (command: StageMessageCommand) => {
          return applyStageRuntimeMessage(command)
        },
        z.tuple([messageCommandSchema])
      )(event, ...raw)
    }
  )
}
