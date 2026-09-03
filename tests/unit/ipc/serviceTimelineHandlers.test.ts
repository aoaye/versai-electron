import { ipcMain } from 'electron'
import { registerServiceTimelineHandlers } from '../../../src/main/ipc/handlers/serviceTimeline'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { clearServiceClock } from '../../../src/db/serviceClock'
import { append, endRun, startRun } from '../../../src/db/repositories/serviceEventRepository'
import { buildAndPersistTimeline } from '../../../src/db/repositories/serviceTimelineRepository'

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

describe('serviceTimeline IPC handlers (VRS-221 Slice C)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    createTestDatabase({ seedCanonical: false })
    clearServiceClock()
    registerServiceTimelineHandlers()
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  async function seedTimelineRun(): Promise<Awaited<ReturnType<typeof startRun>>> {
    const run = await startRun({ title: 'IPC timeline', startSource: 'EXPLICIT' })
    const worship = await append(run.id, {
      eventType: 'SERVICE_PHASE_CHANGED',
      dataLevel: 'INTERPRETED',
      source: 'SYSTEM',
      startMs: 1000,
      payload: {
        payloadVersion: 1,
        phase: 'WORSHIP',
        previousPhase: null,
        confidence: 0.9,
        evidenceIds: ['ev-w'],
        analysisRunId: 'ar-1',
        recognizerVersion: 'phase-recognizer-v1',
        configVersion: 'phase-recognizer-v1-default',
        transitionReason: 'promote'
      }
    })
    await append(run.id, {
      eventType: 'SERVICE_PHASE_CHANGED',
      dataLevel: 'INTERPRETED',
      source: 'SYSTEM',
      startMs: 5000,
      supersedesEventId: worship.id,
      payload: {
        payloadVersion: 1,
        phase: 'SERMON',
        previousPhase: 'WORSHIP',
        confidence: 0.85,
        evidenceIds: ['ev-s'],
        analysisRunId: 'ar-1',
        recognizerVersion: 'phase-recognizer-v1',
        configVersion: 'phase-recognizer-v1-default',
        transitionReason: 'promote'
      }
    })
    await endRun(run.id)
    await buildAndPersistTimeline(run.id)
    return run
  }

  it('rejects unauthorized senders', async () => {
    const get = registeredHandle('serviceTimeline:getCurrent')
    const res = (await get(unauthorizedEvent, 'run-1')) as {
      success: boolean
      error?: { message: string }
    }
    expect(res.success).toBe(false)
    expect(res.error?.message).toBe('Unauthorized')
  })

  it('returns current version, paged segments, and summary for operator', async () => {
    const run = await seedTimelineRun()

    const getCurrent = registeredHandle('serviceTimeline:getCurrent')
    const current = (await getCurrent(operatorEvent, run.id)) as {
      success: boolean
      data: { id: string; version: number }
    }
    expect(current.success).toBe(true)
    expect(current.data.version).toBe(1)

    const listSegments = registeredHandle('serviceTimeline:listSegments')
    const page = (await listSegments(operatorEvent, current.data.id, { limit: 1 })) as {
      success: boolean
      data: unknown[]
    }
    expect(page.success).toBe(true)
    expect(page.data).toHaveLength(1)

    const getSummary = registeredHandle('serviceTimeline:getSummary')
    const summary = (await getSummary(operatorEvent, run.id)) as {
      success: boolean
      data: { segmentCount: number; phaseSegmentCount: number }
    }
    expect(summary.success).toBe(true)
    expect(summary.data.segmentCount).toBeGreaterThan(0)
    expect(summary.data.phaseSegmentCount).toBeGreaterThan(0)
  })

  it('appends override and regenerates via IPC', async () => {
    const run = await seedTimelineRun()
    const getCurrent = registeredHandle('serviceTimeline:getCurrent')
    const current = (await getCurrent(operatorEvent, run.id)) as {
      success: boolean
      data: { id: string }
    }

    const listSegments = registeredHandle('serviceTimeline:listSegments')
    const segments = (await listSegments(operatorEvent, current.data.id)) as {
      success: boolean
      data: Array<{ id: string; phase: string | null }>
    }
    const worship = segments.data.find((s) => s.phase === 'WORSHIP')!

    const appendOverride = registeredHandle('serviceTimeline:appendOverride')
    const override = (await appendOverride(operatorEvent, {
      serviceRunId: run.id,
      kind: 'relabel',
      targetSegmentIds: [worship.id],
      phase: 'PRAYER'
    })) as { success: boolean; data: { kind: string } }
    expect(override.success).toBe(true)
    expect(override.data.kind).toBe('relabel')

    const regenerate = registeredHandle('serviceTimeline:regenerate')
    const regen = (await regenerate(operatorEvent, run.id)) as {
      success: boolean
      data: { timeline: { version: number }; conflicts: unknown[] }
    }
    expect(regen.success).toBe(true)
    expect(regen.data.timeline.version).toBe(2)
  })
})
