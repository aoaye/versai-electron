import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { getAppSettings } from '../../store'
import { z } from 'zod'
import { wrapHandler } from '../wrapHandler'
import { getMainWindow } from '../../windowManager'
import {
  lyricManualAnchorSchema,
  lyricTrackingLiveSongContextSchema
} from '../../../shared/lyricTracking/coordinator'
import {
  bindTrackingSong,
  getLyricTrackingCoordinator,
  getLyricTrackingDiagnostics,
  installVadLyricTrackingBridge,
  stopLyricTracking
} from '../../lyricTracking/lyricTrackingHost'

function isOperatorSender(event: { sender: { id: number } }): boolean {
  const main = getMainWindow()
  return Boolean(main && !main.isDestroyed() && event.sender.id === main.webContents.id)
}

function unauthorized(): { success: false; error: { message: string } } {
  return { success: false, error: { message: 'Unauthorized' } }
}

const bindSchema = z.tuple([lyricTrackingLiveSongContextSchema])
const unbindSchema = z.tuple([z.string().optional()])
const manualAnchorSchema = z.tuple([lyricManualAnchorSchema])

export function registerLyricTrackingHandlers(): void {
  installVadLyricTrackingBridge()

  ipcMain.handle('lyricTracking:getSnapshot', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(async () => getLyricTrackingCoordinator().getSnapshot())(event)
  })

  ipcMain.handle(
    'lyricTracking:bindLiveSong',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (context) => {
        return bindTrackingSong(
          context as import('../../../shared/lyricTracking/coordinator').LyricTrackingLiveSongContext,
          getAppSettings().lyricTrackingEnabled !== false
        )
      }, bindSchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'lyricTracking:unbindLiveSong',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (reason?: string) => {
        return stopLyricTracking(reason ?? 'unbind')
      }, unbindSchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'lyricTracking:manualAnchor',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (input) => {
        return getLyricTrackingCoordinator().manualAnchor(input)
      }, manualAnchorSchema)(event, ...raw)
    }
  )

  ipcMain.handle(
    'lyricTracking:getDiagnostics',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (options?: { includeRawText?: boolean }) => {
          return getLyricTrackingDiagnostics(options)
        },
        z.tuple([z.object({ includeRawText: z.boolean().optional() }).optional()])
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'lyricTracking:recordOperatorCue',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (input: { slideId: string }) => {
          getLyricTrackingCoordinator().recordOperatorCue(input)
        },
        z.tuple([z.object({ slideId: z.string().min(1) })])
      )(event, ...raw)
    }
  )
}
