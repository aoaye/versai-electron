import { ipcMain } from 'electron'
import { registerServiceClockHandlers } from '../../../src/main/ipc/handlers/serviceClock'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { clearServiceClock, startServiceClock } from '../../../src/db/serviceClock'
import { startRun } from '../../../src/db/repositories/serviceEventRepository'
import { audioSampleAdapter } from '../../../src/shared/serviceClockAdapters'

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

describe('serviceClock IPC handlers', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    createTestDatabase({ seedCanonical: false })
    clearServiceClock()
    registerServiceClockHandlers()
  })

  afterEach(() => {
    closeActiveTestDatabase()
    clearServiceClock()
  })

  it('rejects unauthorized senders', async () => {
    const snap = registeredHandle('serviceClock:getSnapshot')
    const result = await snap({ sender: { id: 999 } })
    expect(result).toEqual({ success: false, error: { message: 'Unauthorized' } })
  })

  it('snapshots and appends/lists/closes mappings for the operator window', async () => {
    const operator = { sender: { id: 1 } }
    const run = await startRun({ title: 'Clock IPC', startSource: 'EXPLICIT' })
    startServiceClock(run.id, Date.now())

    const getSnapshot = registeredHandle('serviceClock:getSnapshot')
    const appendMapping = registeredHandle('serviceClock:appendMapping')
    const listMappings = registeredHandle('serviceClock:listMappings')
    const closeMapping = registeredHandle('serviceClock:closeMapping')

    const snap = (await getSnapshot(operator)) as {
      success: boolean
      data: { active: boolean; runId: string | null }
    }
    expect(snap.success).toBe(true)
    expect(snap.data.active).toBe(true)
    expect(snap.data.runId).toBe(run.id)

    const appended = (await appendMapping(
      operator,
      audioSampleAdapter({
        serviceRunId: run.id,
        sourceId: 'ipc-bus',
        sampleAnchor: 0,
        sampleRate: 48_000,
        serviceUsAnchor: 0
      })
    )) as { success: boolean; data: { id: string } }
    expect(appended.success).toBe(true)

    const listed = (await listMappings(operator, run.id)) as {
      success: boolean
      data: Array<{ id: string }>
    }
    expect(listed.data).toHaveLength(1)

    const closed = (await closeMapping(operator, appended.data.id, 1_000_000)) as {
      success: boolean
      data: { observationEndUs: number | null }
    }
    expect(closed.success).toBe(true)
    expect(closed.data.observationEndUs).toBe(1_000_000)
  })
})
