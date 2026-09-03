import { ipcMain } from 'electron'
import { registerServiceEventsHandlers } from '../../../src/main/ipc/handlers/serviceEvents'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { clearServiceClock } from '../../../src/db/serviceClock'
import { releaseRunCapabilityFreeze } from '../../../src/main/entitlements/runCapabilityFreeze'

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

const setCapability = jest.fn()
jest.mock('../../../src/main/ndi/ndiOutputService', () => ({
  getNdiOutputService: () => ({ setCapability })
}))

jest.mock('../../../src/main/entitlements/entitlementService', () => ({
  getEntitlementSnapshot: () => ({
    resolveGeneration: 1,
    providerKind: 'core',
    context: {
      accountId: null,
      organizationId: null,
      locationId: null,
      deviceId: null
    },
    catalogueRevision: 'core@1',
    product: { productId: 'product:core-free', displayName: 'Core', lifecycle: 'core' },
    status: 'ready',
    errorCode: null,
    errorDetail: null,
    issuedAtMs: null,
    refreshAtMs: null,
    expiresAtMs: null,
    offlineValidUntilMs: null,
    decisions: {},
    usageObservations: []
  })
}))

jest.mock('../../../src/main/lyricTracking/lyricTrackingHost', () => ({
  feedLyricTrackingFactual: jest.fn(),
  stopLyricTracking: jest.fn()
}))

jest.mock('../../../src/main/serviceUnderstanding/phaseRecognitionHost', () => ({
  feedPhaseRecognitionFactual: jest.fn(),
  flushPhaseRecognitionPersists: jest.fn(async () => undefined),
  preparePhaseRecognitionServiceEnding: jest.fn(),
  stopPhaseRecognition: jest.fn()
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
    releaseRunCapabilityFreeze()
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
    })) as {
      success: boolean
      data: { id: string; capabilitySnapshot: { preflight: { completed: boolean } } }
    }
    expect(started.success).toBe(true)
    expect(started.data.capabilitySnapshot.preflight.completed).toBe(true)

    const open = (await getOpen(operator)) as { success: boolean; data: { id: string } }
    expect(open.data.id).toBe(started.data.id)

    const listed = (await list(operator, started.data.id, {})) as {
      success: boolean
      data: Array<{ eventType: string; sequence: number }>
    }
    expect(listed.data[0].eventType).toBe('SERVICE_STARTED')

    const ended = (await end(operator, started.data.id)) as { success: boolean }
    expect(ended.success).toBe(true)
    expect(setCapability).toHaveBeenCalled()
  })

  it('binds fallback preflight incomplete and re-syncs NDI on discard', async () => {
    const operator = { sender: { id: 1 } }
    const start = registeredHandle('serviceEvents:startRun')
    const discard = registeredHandle('serviceEvents:discardRun')

    const started = (await start(operator, {
      title: 'Fallback',
      startSource: 'FIRST_LIVE'
    })) as {
      success: boolean
      data: { id: string; capabilitySnapshot: { preflight: { completed: boolean } } }
    }
    expect(started.success).toBe(true)
    expect(started.data.capabilitySnapshot.preflight.completed).toBe(false)

    const discarded = (await discard(operator, started.data.id)) as { success: boolean }
    expect(discarded.success).toBe(true)
    expect(setCapability).toHaveBeenCalled()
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

  it('rejects SERVICE_PHASE_CHANGED via IPC for INTERPRETED and FACTUAL forges', async () => {
    const operator = { sender: { id: 1 } }
    const start = registeredHandle('serviceEvents:startRun')
    const append = registeredHandle('serviceEvents:append')
    const started = (await start(operator, {
      title: 'No phase forge',
      startSource: 'EXPLICIT'
    })) as { success: boolean; data: { id: string } }

    const phasePayload = {
      payloadVersion: 1 as const,
      phase: 'WORSHIP' as const,
      confidence: 0.8,
      evidenceIds: ['e1'],
      analysisRunId: null,
      recognizerVersion: 'phase-recognizer-v1',
      configVersion: 'phase-recognizer-v1-default'
    }

    const asInterpreted = await append(operator, started.data.id, {
      eventType: 'SERVICE_PHASE_CHANGED',
      dataLevel: 'INTERPRETED',
      source: 'SYSTEM',
      confidence: 0.8,
      payload: phasePayload
    })
    expect(asInterpreted).toMatchObject({ success: false })

    const asFactual = await append(operator, started.data.id, {
      eventType: 'SERVICE_PHASE_CHANGED',
      dataLevel: 'FACTUAL',
      source: 'SYSTEM',
      confidence: 0.8,
      payload: phasePayload
    })
    expect(asFactual).toMatchObject({ success: false })
  })

  it('startRun feeds SERVICE_STARTED into phase recognition', async () => {
    const { feedPhaseRecognitionFactual } =
      await import('../../../src/main/serviceUnderstanding/phaseRecognitionHost')
    const operator = { sender: { id: 1 } }
    const start = registeredHandle('serviceEvents:startRun')
    const started = (await start(operator, {
      title: 'Bootstrap phase',
      startSource: 'EXPLICIT'
    })) as { success: boolean; data: { id: string } }

    expect(started.success).toBe(true)
    expect(feedPhaseRecognitionFactual).toHaveBeenCalled()
    const fed = (feedPhaseRecognitionFactual as jest.Mock).mock.calls.at(-1)?.[0] as Array<{
      eventType: string
    }>
    expect(fed.some((e) => e.eventType === 'SERVICE_STARTED')).toBe(true)
  })

  it('endRun feeds SERVICE_ENDED into phase recognition then stops', async () => {
    const { feedPhaseRecognitionFactual, flushPhaseRecognitionPersists, stopPhaseRecognition } =
      await import('../../../src/main/serviceUnderstanding/phaseRecognitionHost')
    const operator = { sender: { id: 1 } }
    const start = registeredHandle('serviceEvents:startRun')
    const end = registeredHandle('serviceEvents:endRun')
    const started = (await start(operator, {
      title: 'End phase',
      startSource: 'EXPLICIT'
    })) as { success: boolean; data: { id: string } }

    await end(operator, started.data.id)
    const fedCalls = (feedPhaseRecognitionFactual as jest.Mock).mock.calls
    const endedFeed = fedCalls.find((call) =>
      (call[0] as Array<{ eventType: string }>).some((e) => e.eventType === 'SERVICE_ENDED')
    )
    expect(endedFeed).toBeDefined()
    expect(flushPhaseRecognitionPersists).toHaveBeenCalled()
    expect(stopPhaseRecognition).toHaveBeenCalledWith('service_ended', started.data.id)
  })
})
