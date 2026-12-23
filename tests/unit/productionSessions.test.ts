import { EventEmitter } from 'node:events'
import type { BrowserWindow, IpcMainInvokeEvent, WebContents } from 'electron'
import { ProductionSessions } from '../../src/main/productionSessions'

function windowStub(): BrowserWindow {
  const webContents = Object.assign(new EventEmitter(), {
    mainFrame: {},
    isDestroyed: () => false,
    isLoadingMainFrame: jest.fn(() => false),
    send: jest.fn()
  })
  return { isDestroyed: () => false, webContents } as unknown as BrowserWindow
}

describe('production delivery authorization', () => {
  const operator = windowStub()
  const event = {
    sender: operator.webContents,
    senderFrame: operator.webContents.mainFrame
  } as IpcMainInvokeEvent
  let win: BrowserWindow
  let output: WebContents
  let sessions: ProductionSessions
  let standby = false
  beforeEach(() => {
    win = windowStub()
    output = win.webContents
    standby = false
    sessions = new ProductionSessions(
      () => win,
      () => operator,
      () => standby
    )
    sessions.watch(output)
    output.emit('did-finish-load')
  })
  it('rejects non-operator senders, subframes, Stage, missing readiness and standby', () => {
    expect(sessions.begin({ ...event, sender: output }, 'Audience')).toBeNull()
    expect(sessions.begin({ ...event, senderFrame: output.mainFrame }, 'Audience')).toBeNull()
    expect(sessions.begin(event, 'Stage' as 'Audience')).toBeNull()
    standby = true
    expect(sessions.begin(event, 'Stream')).toBeNull()
    standby = false
    win = windowStub()
    expect(sessions.begin(event, 'Audience')).toBeNull()
    expect(output.send).not.toHaveBeenCalled()
  })
  it('rejects old frames and clears after replacement or a new send to the same window', () => {
    const first = sessions.begin(event, 'Stream')
    const next = sessions.begin(event, 'Stream')
    expect(sessions.send(event, next, { notice: 'Current' })).toBe(true)
    expect(sessions.end(event, first)).toBe(false)
    expect(sessions.send(event, first, { notice: 'Expired' })).toBe(false)
    expect(output.send).toHaveBeenLastCalledWith('production:update', { notice: 'Current' })
    win = windowStub()
    sessions.watch(win.webContents)
    win.webContents.emit('did-finish-load')
    expect(sessions.send(event, next, { notice: 'Old' })).toBe(false)
    expect(sessions.end(event, next)).toBe(false)
    expect(win.webContents.send).not.toHaveBeenCalled()
  })
  it('revokes on navigation, renderer loss and destruction even after readiness returns', () => {
    for (const name of ['did-start-navigation', 'render-process-gone', 'destroyed']) {
      const id = sessions.begin(event, 'Audience')
      expect(id).toBeTruthy()
      output.emit(name, { isMainFrame: true })
      expect(sessions.begin(event, 'Audience')).toBeNull()
      output.emit('did-finish-load')
      expect(sessions.send(event, id, { notice: 'Old' })).toBe(false)
    }
  })
  it('requires a fresh window when moving a previously published output, even just after clear', () => {
    const id = sessions.begin(event, 'Audience')
    expect(sessions.hasAuthorizedLayers(output)).toBe(true)
    expect(sessions.send(event, id, { notice: 'Private to this destination' })).toBe(true)
    expect(sessions.send(event, id, {})).toBe(true)
    expect(output.send).toHaveBeenLastCalledWith('production:update', {})
    expect(sessions.end(event, id)).toBe(true)
    expect(sessions.hasAuthorizedLayers(output)).toBe(true)
    expect(sessions.hasAuthorizedLayers(windowStub().webContents)).toBe(false)
  })
  it('fails closed on malformed frames and delivery errors', () => {
    for (const bad of [
      { inset: true },
      { notice: 'abc', extra: 1 },
      { notice: 'x'.repeat(121) },
      { image: 'file:private' }
    ]) {
      const id = sessions.begin(event, 'Audience')
      expect(sessions.send(event, id, bad)).toBe(false)
      expect(sessions.send(event, id, { notice: 'Valid' })).toBe(false)
    }
    const id = sessions.begin(event, 'Audience')
    jest.mocked(output.send).mockImplementationOnce(() => {
      throw Error('closed')
    })
    expect(sessions.send(event, id, { notice: 'test' })).toBe(false)
    expect(sessions.end(event, id)).toBe(false)
  })
})
