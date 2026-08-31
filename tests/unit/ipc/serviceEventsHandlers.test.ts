import { ipcMain } from 'electron'
import { registerServiceEventsHandlers } from '../../../src/main/ipc/handlers/serviceEvents'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { clearServiceClock } from '../../../src/db/serviceClock'

jest.mock('electron', () => ({
  ipcMain: {
    handle: jest.fn(),
    on: jest.fn()
  },
  BrowserWindow: {
    getAllWindows: () => []
  }
}))

jest.mock('../../../src/main/windowManager', () => ({
  getMainWindow: () => ({
    isDestroyed: () => false,
    webContents: { id: 1 }
  })
}))

type HandleFn = (...args: unknown[]) => Promise<unknown>

function registeredHandle(channel: string): HandleFn {
  const call = (ipcMain.handle as jest.Mock).mock.calls.find((entry) => entry[0] === channel)
  if (!call) throw new Error(`missing ${channel}`)
  return call[1] as HandleFn
}

describe('serviceEvents IPC handlers', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    createTestDatabase({ seedCanonical: false })
    clearServiceClock()
    registerServiceEventsHandlers()
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('rejects unauthorized senders', async () => {
    const start = registeredHandle('serviceEvents:startRun')
    const result = await start(
      { sender: { id: 999 } },
      {
        title: 'Nope',
        startSource: 'EXPLICIT'
      }
    )
    expect(result).toEqual({ success: false, error: { message: 'Unauthorized' } })
  })

  it('starts, lists, ends for the operator window', async () => {
    const operator = { sender: { id: 1 } }
    const start = registeredHandle('serviceEvents:startRun')
    const list = registeredHandle('serviceEvents:list')
    const end = registeredHandle('serviceEvents:endRun')
    const getOpen = registeredHandle('serviceEvents:getOpenRun')

    const started = (await start(operator, {
      title: 'IPC Service',
      startSource: 'EXPLICIT'
    })) as { success: boolean; data: { id: string } }
    expect(started.success).toBe(true)

    const open = (await getOpen(operator)) as { success: boolean; data: { id: string } }
    expect(open.data.id).toBe(started.data.id)

    const listed = (await list(operator, started.data.id, {})) as {
      success: boolean
      data: Array<{ eventType: string; sequence: number }>
    }
    expect(listed.data[0].eventType).toBe('SERVICE_STARTED')

    const ended = (await end(operator, started.data.id)) as { success: boolean }
    expect(ended.success).toBe(true)
  })

  it('rejects invalid payload / type combinations', async () => {
    const operator = { sender: { id: 1 } }
    const start = registeredHandle('serviceEvents:startRun')
    const append = registeredHandle('serviceEvents:append')
    const started = (await start(operator, {
      title: 'Bad payload',
      startSource: 'EXPLICIT'
    })) as { success: boolean; data: { id: string } }

    const result = await append(operator, started.data.id, {
      eventType: 'SLIDE_DISPLAYED',
      source: 'OPERATOR',
      payload: { payloadVersion: 1 }
    })
    expect(result).toMatchObject({ success: false })
  })

  it('rejects INTERPRETED events from the renderer IPC path', async () => {
    const operator = { sender: { id: 1 } }
    const start = registeredHandle('serviceEvents:startRun')
    const append = registeredHandle('serviceEvents:append')
    const started = (await start(operator, {
      title: 'No forge',
      startSource: 'EXPLICIT'
    })) as { success: boolean; data: { id: string } }

    const result = await append(operator, started.data.id, {
      eventType: 'SONG_POSITION_INFERRED',
      dataLevel: 'INTERPRETED',
      source: 'SYSTEM',
      confidence: 0.9,
      payload: {
        payloadVersion: 1,
        mode: 'TRACKING',
        policyVersion: 1,
        sourceEventIds: []
      }
    })
    expect(result).toMatchObject({ success: false })
  })
})
