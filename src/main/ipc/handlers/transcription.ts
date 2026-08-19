import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { getMainWindow } from '../../windowManager'
import { wrapHandler } from '../wrapHandler'
import type { TranscriptionConfig, TranscriptionHypothesis } from '../../../shared/transcription'
import { getTranscriptionHost } from '../../transcription/transcriptionHost'

function isOperatorSender(event: { sender: { id: number } }): boolean {
  const main = getMainWindow()
  return Boolean(main && !main.isDestroyed() && event.sender.id === main.webContents.id)
}

function unauthorized(): { success: false; error: { message: string } } {
  return { success: false, error: { message: 'Unauthorized' } }
}

const configSchema = z
  .object({
    sampleRate: z.number().optional(),
    windowMs: z.number().optional(),
    hopMs: z.number().optional(),
    minWindowMs: z.number().optional(),
    policy: z.enum(['windowed', 'vad-gated-decode-once']).optional(),
    modelId: z.string().optional(),
    backendId: z.string().optional()
  })
  .optional()

function parseConfig(raw: unknown): Partial<TranscriptionConfig> | undefined {
  if (raw === undefined) return undefined
  const parsed = configSchema.safeParse(raw)
  if (!parsed.success) {
    throw new Error('Invalid transcription config')
  }
  return parsed.data
}

function broadcastHypothesis(hypothesis: TranscriptionHypothesis): void {
  const main = getMainWindow()
  if (main && !main.isDestroyed()) {
    main.webContents.send('transcription:hypothesis', hypothesis)
  }
}

export function registerTranscriptionHandlers(): void {
  const host = getTranscriptionHost()
  host.onHypothesis(broadcastHypothesis)

  ipcMain.handle('transcription:start', async (event: IpcMainInvokeEvent, raw?: unknown) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => {
      await getTranscriptionHost().start(parseConfig(raw))
      return getTranscriptionHost().getStatus()
    })(event)
  })

  ipcMain.handle('transcription:stop', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => {
      await getTranscriptionHost().stop()
      return getTranscriptionHost().getStatus()
    })(event)
  })

  ipcMain.handle('transcription:get-status', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => getTranscriptionHost().getStatus())(event)
  })
}
