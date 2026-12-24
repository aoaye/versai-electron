import type { IpcMainInvokeEvent } from 'electron'
import { getMainWindow } from '../windowManager'

export function operatorFrame(event: IpcMainInvokeEvent): boolean {
  const main = getMainWindow()
  return Boolean(
    main &&
    !main.isDestroyed() &&
    event.sender === main.webContents &&
    event.senderFrame &&
    event.senderFrame === main.webContents.mainFrame
  )
}
