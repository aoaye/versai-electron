import { ipcMain } from 'electron'
import { registerServiceTranscriptHandlers } from '../../../src/main/ipc/handlers/serviceTranscript'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { clearServiceClock } from '../../../src/db/serviceClock'
import { startRun } from '../../../src/db/repositories/serviceEventRepository'
import {
  appendCommittedSegment,
  openOrGetTranscriptSession
} from '../../../src/db/repositories/transcriptRepository'
import type { TranscriptRetentionMode } from '../../../src/shared/serviceTranscript'

let retentionMode: TranscriptRetentionMode = 'SAVE_LOCAL'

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
    transcriptRetentionMode: retentionMode,
    transcriptRetentionDays: 30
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

describe('serviceTranscript IPC handlers (VRS-218)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    createTestDatabase({ seedCanonical: false })
    clearServiceClock()
    retentionMode = 'SAVE_LOCAL'
    registerServiceTranscriptHandlers()
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('rejects unauthorized senders', async () => {
    const get = registeredHandle('serviceTranscript:getSessionForRun')
    const res = (await get(unauthorizedEvent, 'run-1')) as {
      success: boolean
      error?: { message: string }
    }
    expect(res.success).toBe(false)
    expect(res.error?.message).toBe('Unauthorized')
  })

  it('lists segments and exports for operator', async () => {
    const run = await startRun({ title: 'IPC', startSource: 'EXPLICIT' })
    const session = await openOrGetTranscriptSession({
      serviceRunId: run.id,
      providerId: 'p',
      modelId: 'm',
      backendId: 'b',
      policyId: 'local-agreement-2',
      retentionMode: 'SAVE_LOCAL'
    })
    await appendCommittedSegment({
      sessionId: session!.id,
      serviceRunId: run.id,
      text: 'hi',
      startServiceUs: 1,
      endServiceUs: 2,
      hypothesisWindowStartMs: null,
      hypothesisWindowEndMs: null
    })

    const list = registeredHandle('serviceTranscript:listSegments')
    const listed = (await list(operatorEvent, session!.id)) as {
      success: boolean
      data: Array<{ text: string }>
    }
    expect(listed.success).toBe(true)
    expect(listed.data).toHaveLength(1)
    expect(listed.data[0].text).toBe('hi')

    const exportFn = registeredHandle('serviceTranscript:exportSession')
    const exported = (await exportFn(operatorEvent, session!.id)) as {
      success: boolean
      data: { segments: unknown[] }
    }
    expect(exported.success).toBe(true)
    expect(exported.data.segments).toHaveLength(1)
  })

  it('blocks analysis start when retention is OFF', async () => {
    retentionMode = 'OFF'
    const run = await startRun({ title: 'Blocked', startSource: 'EXPLICIT' })
    const start = registeredHandle('serviceTranscript:startAnalysisRun')
    const res = (await start(operatorEvent, {
      serviceRunId: run.id,
      featureId: 'f',
      taskId: 't',
      sourceHashes: {}
    })) as { success: boolean; error?: { message: string } }
    expect(res.success).toBe(false)
    expect(res.error?.message).toMatch(/OFF/i)
  })
})

it('rejects cleanup and cancellation outside the operator main frame', async () => {
  registerServiceTranscriptHandlers()
  for (const channel of ['serviceTranscript:cleanUp', 'serviceTranscript:cancelCleanup']) {
    for (const event of [unauthorizedEvent, operatorEvent]) {
      await expect(registeredHandle(channel)(event, 'r', 's')).resolves.toMatchObject({
        success: false,
        error: { message: 'Unauthorized' }
      })
    }
  }
})

it('denies generic status, cancellation and cleanup installation to other windows', async () => {
  const { registerStructuredGenerationHandlers } =
    await import('../../../src/main/ipc/handlers/structuredGeneration')
  registerStructuredGenerationHandlers()
  for (const method of ['getStatus', 'cancel', 'installModel']) {
    await expect(
      registeredHandle('structuredGeneration:' + method)(unauthorizedEvent, 'spokenly-cleanup-1')
    ).resolves.toMatchObject({ success: false, error: { message: 'Unauthorized' } })
  }
})
