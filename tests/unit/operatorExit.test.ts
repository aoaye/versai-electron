import { EventEmitter } from 'node:events'
import type { App, BrowserWindow, IpcMainEvent } from 'electron'
import { guardOperatorExit } from '../../src/main/operatorExit'

function setup(): {
  app: EventEmitter
  win: EventEmitter & { close: jest.Mock }
  contents: EventEmitter & { send: jest.Mock }
  event: { preventDefault: jest.Mock }
  reply: ReturnType<typeof guardOperatorExit>
  finishSession: jest.Mock
  sender: IpcMainEvent
} {
  const app = Object.assign(new EventEmitter(), { quit: jest.fn() })
  const contents = Object.assign(new EventEmitter(), {
    mainFrame: {},
    send: jest.fn(),
    isDestroyed: () => false,
    isCrashed: () => false
  })
  const event = { preventDefault: jest.fn() }
  const win = Object.assign(new EventEmitter(), {
    webContents: contents,
    isDestroyed: () => false,
    isMinimized: () => false,
    show: jest.fn(),
    close: jest.fn()
  })
  const finishSession = jest.fn()
  const reply = guardOperatorExit(
    app as unknown as App,
    win as unknown as BrowserWindow,
    finishSession
  )
  const sender = { sender: contents, senderFrame: contents.mainFrame } as unknown as IpcMainEvent
  return { app, win, contents, event, reply, sender, finishSession }
}

it('coalesces requests and rejects stale, malformed, subframe and other window replies', () => {
  const { app, win, contents, event, reply, sender, finishSession } = setup()
  reply(sender, 'ready', undefined)
  win.emit('close', event)
  app.emit('before-quit', event)
  expect(event.preventDefault).toHaveBeenCalledTimes(2)
  expect(contents.send).toHaveBeenCalledTimes(1)
  const id = contents.send.mock.calls[0][1]
  reply({ ...sender, senderFrame: {} } as IpcMainEvent, id, true)
  reply({ ...sender, sender: {} } as IpcMainEvent, id, true)
  reply(sender, id, 1)
  reply(sender, id, false)
  win.emit('close', event)
  reply(sender, id, true)
  expect(win.close).not.toHaveBeenCalled()
  const next = contents.send.mock.calls[1][1]
  reply(sender, next, true)
  reply(sender, next, true)
  expect(win.close).toHaveBeenCalledTimes(1)
  event.preventDefault.mockClear()
  win.emit('close', event)
  expect(event.preventDefault).not.toHaveBeenCalled()
  expect(finishSession).not.toHaveBeenCalled()
  win.emit('closed')
  expect(finishSession).toHaveBeenCalledTimes(1)
  expect(app.listenerCount('before-quit')).toBe(0)
})

it('allows startup and crashed windows to close and invalidates pre-navigation decisions', () => {
  const { win, contents, event, reply, sender } = setup()
  win.emit('close', event)
  expect(event.preventDefault).not.toHaveBeenCalled()
  for (const reason of ['did-navigate', 'render-process-gone']) {
    reply(sender, 'ready', undefined)
    win.emit('close', event)
    const id = contents.send.mock.calls.at(-1)?.[1]
    contents.emit(reason)
    reply(sender, id, true)
    expect(win.close).not.toHaveBeenCalled()
    event.preventDefault.mockClear()
    win.emit('close', event)
    expect(event.preventDefault).not.toHaveBeenCalled()
  }
})
