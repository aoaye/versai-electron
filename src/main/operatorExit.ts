import type { App, BrowserWindow, IpcMainEvent } from 'electron'

let serial = 0

/** Only the operator's current top-level renderer may answer its own close request. */
export function guardOperatorExit(
  app: App,
  win: BrowserWindow,
  finishSession: () => void
): (event: IpcMainEvent, id: unknown, allow: unknown) => void {
  let ready = false
  let pending: number | null = null
  let approved = false
  let quitting = false
  let closing = false
  const reset = (): void => {
    closing = false
    ready = false
    pending = null
    approved = false
    quitting = false
  }
  win.webContents.on('render-process-gone', reset)
  win.webContents.on('did-navigate', reset)
  const request = (event: { preventDefault: () => void }, quit: boolean): void => {
    if (!ready || win.isDestroyed() || win.webContents.isDestroyed() || win.webContents.isCrashed())
      return
    event.preventDefault()
    if (win.isMinimized()) win.restore()
    win.show()
    quitting ||= quit
    if (pending !== null) return
    pending = ++serial
    win.webContents.send('window:request-exit', pending)
  }
  const beforeQuit = (event: Electron.Event): void => request(event, true)
  app.on('before-quit', beforeQuit)
  win.on('close', (event) => {
    if (approved) {
      approved = false
      closing = true
      return
    }
    request(event, false)
  })
  win.once('closed', () => {
    app.removeListener('before-quit', beforeQuit)
    if (closing) finishSession()
    if (quitting) setImmediate(() => app.quit())
  })
  return (event, id, allow) => {
    if (
      win.isDestroyed() ||
      event.sender !== win.webContents ||
      event.senderFrame !== win.webContents.mainFrame
    )
      return
    if (id === 'ready') {
      ready = true
      return
    }
    if (pending === null || pending !== id || typeof allow !== 'boolean') return
    pending = null
    if (!allow) {
      quitting = false
      return
    }
    approved = true
    win.close()
  }
}
