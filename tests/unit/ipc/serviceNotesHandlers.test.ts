import { ipcMain } from 'electron'
import { registerServiceNotesHandlers } from '../../../src/main/ipc/handlers/serviceNotes'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { clearServiceClock, setServiceClockPerfNow } from '../../../src/db/serviceClock'
import { append, endRun, startRun } from '../../../src/db/repositories/serviceEventRepository'
import { buildAndPersistTimeline } from '../../../src/db/repositories/serviceTimelineRepository'
import { buildAndPersistFacts } from '../../../src/db/repositories/serviceFactsRepository'
import { buildAndPersistNotes } from '../../../src/db/repositories/serviceNotesRepository'
import {
  appendCommittedSegment,
  openOrGetTranscriptSession
} from '../../../src/db/repositories/transcriptRepository'
import type { FactParseReference } from '../../../src/shared/serviceUnderstanding/facts'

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

const parseReference: FactParseReference = (text) => {
  if (/Romans\s+8:28/i.test(text)) {
    return {
      ok: true,
      value: { canonicalIds: ['ROM.8.28'], bookId: 'ROM', label: 'Romans 8:28' }
    }
  }
  return { ok: false, error: { code: 'malformed', message: 'no' } }
}

describe('serviceNotes IPC handlers (VRS-225)', () => {
  let perf = 0

  beforeEach(() => {
    jest.clearAllMocks()
    createTestDatabase({ seedCanonical: false })
    clearServiceClock()
    perf = 0
    setServiceClockPerfNow(() => perf)
    registerServiceNotesHandlers()
  })

  afterEach(() => {
    clearServiceClock()
    setServiceClockPerfNow(null)
    closeActiveTestDatabase()
  })

  async function seedNotesRun(): Promise<Awaited<ReturnType<typeof startRun>>> {
    const run = await startRun({
      title: 'IPC notes',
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
    await append(run.id, {
      eventType: 'AGENDA_ITEM_DISPLAYED',
      source: 'OPERATOR',
      startMs: 5_000,
      payload: {
        payloadVersion: 1,
        itemId: 'scripture-1',
        itemType: 'scripture',
        title: 'Romans 8:28'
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
      text: 'He said "walk in love" today. Romans 8:28. We will meet after service for prayer.',
      startServiceUs: 10_000_000,
      endServiceUs: 50_000_000,
      hypothesisWindowStartMs: null,
      hypothesisWindowEndMs: null
    })
    perf = 200_000
    await endRun(run.id)
    await buildAndPersistTimeline(run.id)
    await buildAndPersistFacts(run.id, { parseReference })
    await buildAndPersistNotes(run.id)
    return run
  }

  it('rejects unauthorized senders', async () => {
    const get = registeredHandle('serviceNotes:getCurrent')
    const res = (await get(unauthorizedEvent, 'run-1')) as {
      success: boolean
      error?: { message: string }
    }
    expect(res.success).toBe(false)
    expect(res.error?.message).toBe('Unauthorized')
  })

  it('returns current notes and exports for operator', async () => {
    const run = await seedNotesRun()

    const getCurrent = registeredHandle('serviceNotes:getCurrent')
    const current = (await getCurrent(operatorEvent, run.id)) as {
      success: boolean
      data: { version: number; status: string; document: { sections: unknown[] } }
    }
    expect(current.success).toBe(true)
    expect(current.data.version).toBe(1)
    expect(current.data.status).toBe('DRAFT')
    expect(current.data.document.sections.length).toBeGreaterThan(0)

    const exportMd = registeredHandle('serviceNotes:exportMarkdown')
    const md = (await exportMd(operatorEvent, run.id)) as { success: boolean; data: string }
    expect(md.success).toBe(true)
    expect(md.data).toContain('Service notes')

    const exportJson = registeredHandle('serviceNotes:exportJson')
    const json = (await exportJson(operatorEvent, run.id)) as { success: boolean; data: string }
    expect(json.success).toBe(true)
    expect(JSON.parse(json.data).serviceRunId).toBe(run.id)
  })

  it('accepts, regenerates, and cancels via IPC', async () => {
    const run = await seedNotesRun()

    const getCurrent = registeredHandle('serviceNotes:getCurrent')
    const current = (await getCurrent(operatorEvent, run.id)) as {
      success: boolean
      data: { document: { sections: Array<{ id: string; level: string }> } }
    }
    const chunk = current.data.document.sections.find((s) => s.level === 'CHUNK')
    expect(chunk).toBeTruthy()

    const appendOverride = registeredHandle('serviceNotes:appendOverride')
    const locked = (await appendOverride(operatorEvent, {
      serviceRunId: run.id,
      kind: 'lock_manual',
      targetSectionId: chunk!.id,
      payload: { text: 'IPC locked note' }
    })) as { success: boolean }
    expect(locked.success).toBe(true)

    const regenerate = registeredHandle('serviceNotes:regenerateSection')
    const regen = (await regenerate(operatorEvent, run.id, [chunk!.id])) as {
      success: boolean
      data: { version: { version: number; status: string } }
    }
    expect(regen.success).toBe(true)
    expect(regen.data.version.version).toBe(2)
    expect(regen.data.version.status).toBe('DRAFT')

    const accept = registeredHandle('serviceNotes:accept')
    const accepted = (await accept(operatorEvent, run.id)) as {
      success: boolean
      data: { status: string }
    }
    expect(accepted.success).toBe(true)
    expect(accepted.data.status).toBe('ACCEPTED')

    const cancel = registeredHandle('serviceNotes:cancel')
    const cancelled = (await cancel(operatorEvent, run.id)) as {
      success: boolean
      data: { cancelled: boolean }
    }
    expect(cancelled.success).toBe(true)
  })
})
