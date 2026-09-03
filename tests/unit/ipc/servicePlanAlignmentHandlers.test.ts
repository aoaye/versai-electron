import { ipcMain } from 'electron'
import { registerServicePlanAlignmentHandlers } from '../../../src/main/ipc/handlers/servicePlanAlignment'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { clearServiceClock } from '../../../src/db/serviceClock'
import { append, endRun, startRun } from '../../../src/db/repositories/serviceEventRepository'
import { buildAndPersistTimeline } from '../../../src/db/repositories/serviceTimelineRepository'
import { buildAndPersistAlignment } from '../../../src/db/repositories/planActualAlignmentRepository'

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

jest.mock('../../../src/main/store', () => ({
  getAppSettings: () => ({
    transcriptRetentionMode: 'SAVE_LOCAL'
  })
}))

type HandleFn = (...args: unknown[]) => Promise<unknown>

function registeredHandle(channel: string): HandleFn {
  const call = (ipcMain.handle as jest.Mock).mock.calls.find((entry) => entry[0] === channel)
  if (!call) throw new Error(`missing ${channel}`)
  return call[1] as HandleFn
}

const operatorEvent = { sender: { id: 1 } }
const unauthorizedEvent = { sender: { id: 99 } }

describe('servicePlanAlignment IPC handlers (VRS-222)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    createTestDatabase({ seedCanonical: false })
    clearServiceClock()
    registerServicePlanAlignmentHandlers()
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  async function seedAlignmentRun(): Promise<Awaited<ReturnType<typeof startRun>>> {
    const run = await startRun({
      title: 'IPC alignment',
      startSource: 'EXPLICIT',
      planSnapshot: {
        planId: 'plan-ipc',
        items: [
          {
            id: 'item-1',
            position: 0,
            type: 'song',
            title: 'Song A',
            linkedResourceId: 'item-1',
            linkedResourceKind: 'song'
          }
        ]
      }
    })
    await append(run.id, {
      eventType: 'SONG_STARTED',
      source: 'OPERATOR',
      startMs: 1000,
      payload: {
        payloadVersion: 1,
        itemId: 'item-1',
        title: 'Song A'
      }
    })
    await append(run.id, {
      eventType: 'SONG_ENDED',
      source: 'OPERATOR',
      startMs: 4000,
      payload: {
        payloadVersion: 1,
        itemId: 'item-1'
      }
    })
    await endRun(run.id)
    await buildAndPersistTimeline(run.id)
    await buildAndPersistAlignment(run.id)
    return run
  }

  it('rejects unauthorized senders', async () => {
    const get = registeredHandle('servicePlanAlignment:getCurrent')
    const res = (await get(unauthorizedEvent, 'run-1')) as {
      success: boolean
      error?: { message: string }
    }
    expect(res.success).toBe(false)
    expect(res.error?.message).toBe('Unauthorized')
  })

  it('returns snapshot, current version, pairs, and summary for operator', async () => {
    const run = await seedAlignmentRun()

    const getSnapshot = registeredHandle('servicePlanAlignment:getPlanSnapshot')
    const snap = (await getSnapshot(operatorEvent, run.id)) as {
      success: boolean
      data: { items: unknown[] }
    }
    expect(snap.success).toBe(true)
    expect(snap.data.items).toHaveLength(1)

    const getCurrent = registeredHandle('servicePlanAlignment:getCurrent')
    const current = (await getCurrent(operatorEvent, run.id)) as {
      success: boolean
      data: { id: string; version: number }
    }
    expect(current.success).toBe(true)
    expect(current.data.version).toBe(1)

    const listPairs = registeredHandle('servicePlanAlignment:listPairs')
    const page = (await listPairs(operatorEvent, current.data.id, { limit: 1 })) as {
      success: boolean
      data: unknown[]
    }
    expect(page.success).toBe(true)
    expect(page.data).toHaveLength(1)

    const getSummary = registeredHandle('servicePlanAlignment:getSummary')
    const summary = (await getSummary(operatorEvent, run.id)) as {
      success: boolean
      data: { pairCount: number; matchedCount: number }
    }
    expect(summary.success).toBe(true)
    expect(summary.data.pairCount).toBeGreaterThan(0)
    expect(summary.data.matchedCount).toBeGreaterThanOrEqual(1)
  })

  it('appends override and regenerates via IPC', async () => {
    const run = await seedAlignmentRun()
    const getCurrent = registeredHandle('servicePlanAlignment:getCurrent')
    const current = (await getCurrent(operatorEvent, run.id)) as {
      success: boolean
      data: { id: string }
    }

    const listPairs = registeredHandle('servicePlanAlignment:listPairs')
    const pairs = (await listPairs(operatorEvent, current.data.id)) as {
      success: boolean
      data: Array<{ id: string; observation: string }>
    }
    const matched = pairs.data.find((p) => p.observation === 'MATCHED')!

    const appendOverride = registeredHandle('servicePlanAlignment:appendOverride')
    const override = (await appendOverride(operatorEvent, {
      serviceRunId: run.id,
      kind: 'confirm',
      targetPairIds: [matched.id]
    })) as { success: boolean; data: { kind: string } }
    expect(override.success).toBe(true)
    expect(override.data.kind).toBe('confirm')

    const regenerate = registeredHandle('servicePlanAlignment:regenerate')
    const regen = (await regenerate(operatorEvent, run.id)) as {
      success: boolean
      data: { alignment: { version: number }; conflicts: unknown[] }
    }
    expect(regen.success).toBe(true)
    expect(regen.data.alignment.version).toBe(2)
  })
})
