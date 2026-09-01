import { ipcMain } from 'electron'
import {
  CAPABILITY_DENIED_IPC_CODE,
  CapabilityDeniedError,
  explainCapabilityDecision
} from '../../src/shared/capabilities/enforce'
import { NDI_INTEGRATION_CAPABILITY } from '../../src/shared/ndi'
import { registerNdiHandlers } from '../../src/main/ipc/handlers/ndi'

jest.mock('electron', () => ({
  ipcMain: {
    handle: jest.fn(),
    on: jest.fn()
  },
  BrowserWindow: {
    getAllWindows: () => []
  }
}))

const requireCapabilityForLiveSession = jest.fn()
const isCapabilityAllowedForLiveSession = jest.fn(() => false)

jest.mock('../../src/main/entitlements/capabilityGate', () => ({
  requireCapabilityForLiveSession: (...args: unknown[]) => requireCapabilityForLiveSession(...args),
  isCapabilityAllowedForLiveSession: (...args: unknown[]) =>
    isCapabilityAllowedForLiveSession(...args)
}))

jest.mock('../../src/main/stageRuntime/stageRuntimeService', () => ({
  isOperatorWebContents: () => true
}))

const start = jest.fn(async () => ({ phase: 'running' }))
const stop = jest.fn(async () => ({ phase: 'idle' }))
const getStatus = jest.fn(() => ({ phase: 'idle' }))
const setCapability = jest.fn()
const applySettings = jest.fn(() => ({ phase: 'idle' }))
const subscribe = jest.fn(() => () => undefined)

jest.mock('../../src/main/ndi/ndiOutputService', () => ({
  getNdiOutputService: () => ({
    start,
    stop,
    getStatus,
    setCapability,
    applySettings,
    subscribe
  })
}))

type HandleFn = (...args: unknown[]) => Promise<unknown>

function registeredHandle(channel: string): HandleFn {
  const call = (ipcMain.handle as jest.Mock).mock.calls.find((entry) => entry[0] === channel)
  if (!call) throw new Error(`missing ${channel}`)
  return call[1] as HandleFn
}

describe('ndi IPC capability gate (VRS-187)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    isCapabilityAllowedForLiveSession.mockReturnValue(false)
    registerNdiHandlers()
  })

  it('denies ndi:start when requireCapabilityForLiveSession throws', async () => {
    requireCapabilityForLiveSession.mockImplementation(() => {
      throw new CapabilityDeniedError(
        explainCapabilityDecision({
          outcome: 'DENIED',
          reason: 'not_entitled',
          key: NDI_INTEGRATION_CAPABILITY,
          limit: null,
          remaining: null,
          detail: 'NDI not entitled'
        })
      )
    })

    const handler = registeredHandle('ndi:start')
    const result = (await handler({ sender: { id: 1 } })) as {
      success: boolean
      error?: { code?: string; capability?: { key: string } }
    }

    expect(result.success).toBe(false)
    expect(result.error?.code).toBe(CAPABILITY_DENIED_IPC_CODE)
    expect(result.error?.capability?.key).toBe(NDI_INTEGRATION_CAPABILITY)
    expect(start).not.toHaveBeenCalled()
  })

  it('starts NDI when capability is allowed', async () => {
    requireCapabilityForLiveSession.mockReturnValue({
      outcome: 'ALLOWED',
      reason: 'allowed',
      key: NDI_INTEGRATION_CAPABILITY,
      limit: null,
      remaining: null,
      detail: ''
    })
    start.mockResolvedValue({ phase: 'running' })

    const handler = registeredHandle('ndi:start')
    const result = await handler({ sender: { id: 1 } })
    expect(result).toEqual({ success: true, data: { phase: 'running' } })
    expect(start).toHaveBeenCalled()
  })
})
