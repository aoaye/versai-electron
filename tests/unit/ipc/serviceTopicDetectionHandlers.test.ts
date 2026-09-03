import { ipcMain } from 'electron'
import { registerServiceTopicDetectionHandlers } from '../../../src/main/ipc/handlers/serviceTopicDetection'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { clearServiceClock, setServiceClockPerfNow } from '../../../src/db/serviceClock'
import { append, endRun, startRun } from '../../../src/db/repositories/serviceEventRepository'
import { buildAndPersistTimeline } from '../../../src/db/repositories/serviceTimelineRepository'
import { buildAndPersistTopics } from '../../../src/db/repositories/topicDetectionRepository'
import {
  appendCommittedSegment,
  openOrGetTranscriptSession
} from '../../../src/db/repositories/transcriptRepository'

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

describe('serviceTopicDetection IPC handlers (VRS-223)', () => {
  let perf = 0

  beforeEach(() => {
    jest.clearAllMocks()
    createTestDatabase({ seedCanonical: false })
    clearServiceClock()
    perf = 0
    setServiceClockPerfNow(() => perf)
    registerServiceTopicDetectionHandlers()
  })

  afterEach(() => {
    clearServiceClock()
    setServiceClockPerfNow(null)
    closeActiveTestDatabase()
  })

  async function seedTopicsRun(): Promise<Awaited<ReturnType<typeof startRun>>> {
    const run = await startRun({
      title: 'IPC topics',
      startSource: 'EXPLICIT'
    })
    await append(run.id, {
      eventType: 'SERVICE_PHASE_CHANGED',
      source: 'SYSTEM',
      startMs: 0,
      dataLevel: 'INTERPRETED',
      payload: {
        payloadVersion: 1,
        phase: 'SERMON',
        previousPhase: null,
        confidence: 0.9,
        evidenceIds: ['ev-1'],
        analysisRunId: 'ar-test',
        recognizerVersion: 'phase-recognizer-v1',
        configVersion: 'phase-recognizer-v1-default',
        transitionReason: 'promote'
      }
    })
    const session = await openOrGetTranscriptSession({
      serviceRunId: run.id,
      providerId: 'test',
      modelId: 'test',
      backendId: 'test',
      policyId: 'test',
      retentionMode: 'SAVE_LOCAL'
    })
    await appendCommittedSegment({
      sessionId: session.id,
      serviceRunId: run.id,
      text: 'grace grace and gracious mercy fills this teaching on grace today',
      startServiceUs: 10_000_000,
      endServiceUs: 50_000_000,
      hypothesisWindowStartMs: null,
      hypothesisWindowEndMs: null
    })
    perf = 200_000
    await endRun(run.id)
    await buildAndPersistTimeline(run.id)
    await buildAndPersistTopics(run.id)
    return run
  }

  it('rejects unauthorized senders', async () => {
    const get = registeredHandle('serviceTopicDetection:getCurrent')
    const res = (await get(unauthorizedEvent, 'run-1')) as {
      success: boolean
      error?: { message: string }
    }
    expect(res.success).toBe(false)
    expect(res.error?.message).toBe('Unauthorized')
  })

  it('returns current version, occurrences, and summary for operator', async () => {
    const run = await seedTopicsRun()

    const getCurrent = registeredHandle('serviceTopicDetection:getCurrent')
    const current = (await getCurrent(operatorEvent, run.id)) as {
      success: boolean
      data: { id: string; version: number }
    }
    expect(current.success).toBe(true)
    expect(current.data.version).toBe(1)

    const listOccurrences = registeredHandle('serviceTopicDetection:listOccurrences')
    const page = (await listOccurrences(operatorEvent, current.data.id, { limit: 5 })) as {
      success: boolean
      data: unknown[]
    }
    expect(page.success).toBe(true)
    expect(page.data.length).toBeGreaterThan(0)

    const getSummary = registeredHandle('serviceTopicDetection:getSummary')
    const summary = (await getSummary(operatorEvent, run.id)) as {
      success: boolean
      data: { occurrenceCount: number }
    }
    expect(summary.success).toBe(true)
    expect(summary.data.occurrenceCount).toBeGreaterThan(0)
  })

  it('appends override, regenerates, and cancels via IPC', async () => {
    const run = await seedTopicsRun()
    const getCurrent = registeredHandle('serviceTopicDetection:getCurrent')
    const current = (await getCurrent(operatorEvent, run.id)) as {
      success: boolean
      data: { id: string }
    }
    const listOccurrences = registeredHandle('serviceTopicDetection:listOccurrences')
    const page = (await listOccurrences(operatorEvent, current.data.id)) as {
      success: boolean
      data: Array<{ id: string }>
    }
    const targetId = page.data[0]!.id

    const appendOverride = registeredHandle('serviceTopicDetection:appendOverride')
    const appended = (await appendOverride(operatorEvent, {
      serviceRunId: run.id,
      kind: 'relabel',
      targetOccurrenceIds: [targetId],
      relabelTaxonomyId: 'sermon:faith'
    })) as { success: boolean }
    expect(appended.success).toBe(true)

    const regenerate = registeredHandle('serviceTopicDetection:regenerate')
    const regen = (await regenerate(operatorEvent, run.id)) as {
      success: boolean
      data: { detection: { version: number } }
    }
    expect(regen.success).toBe(true)
    expect(regen.data.detection.version).toBe(2)

    const cancel = registeredHandle('serviceTopicDetection:cancel')
    const cancelled = (await cancel(operatorEvent, run.id)) as {
      success: boolean
      data: { cancelled: boolean }
    }
    expect(cancelled.success).toBe(true)
    expect(typeof cancelled.data.cancelled).toBe('boolean')
  })
})
