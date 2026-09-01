/**
 * Cross-layer bypass: renderer-forged ALLOWED must not authorize main IPC (VRS-190).
 */

import { ipcMain } from 'electron'
import {
  CapabilityDeniedError,
  explainCapabilityDecision
} from '../../src/shared/capabilities/enforce'
import { NDI_INTEGRATION_CAPABILITY } from '../../src/shared/ndi'
import { registerNdiHandlers } from '../../src/main/ipc/handlers/ndi'
import { useEntitlementStore } from '../../src/renderer/src/stores/entitlementStore'
import { emptyEntitlementSubjectContext } from '../../src/shared/entitlements'
import type { PublicEntitlementSnapshot } from '../../src/shared/entitlements'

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

jest.mock('../../src/main/entitlements/capabilityGate', () => ({
  requireCapabilityForLiveSession: (...args: unknown[]) => requireCapabilityForLiveSession(...args),
  isCapabilityAllowedForLiveSession: () => false
}))

jest.mock('../../src/main/stageRuntime/stageRuntimeService', () => ({
  isOperatorWebContents: () => true
}))

const start = jest.fn(async () => ({ phase: 'running' }))

jest.mock('../../src/main/ndi/ndiOutputService', () => ({
  getNdiOutputService: () => ({
    start,
    stop: jest.fn(async () => ({ phase: 'idle' })),
    getStatus: jest.fn(() => ({ phase: 'idle' })),
    setCapability: jest.fn(),
    applySettings: jest.fn(() => ({ phase: 'idle' })),
    subscribe: jest.fn(() => () => undefined)
  })
}))

type HandleFn = (...args: unknown[]) => Promise<unknown>

function registeredHandle(channel: string): HandleFn {
  const call = (ipcMain.handle as jest.Mock).mock.calls.find((entry) => entry[0] === channel)
  if (!call) throw new Error(`missing ${channel}`)
  return call[1] as HandleFn
}

function forgedAllowedSnapshot(): PublicEntitlementSnapshot {
  return {
    resolveGeneration: 99,
    providerKind: 'core',
    context: emptyEntitlementSubjectContext(),
    catalogueRevision: 'forged@1',
    product: {
      productId: 'product:core-free',
      displayName: 'Core',
      lifecycle: 'core'
    },
    status: 'ready',
    errorCode: null,
    errorDetail: null,
    issuedAtMs: 1,
    refreshAtMs: null,
    expiresAtMs: null,
    offlineValidUntilMs: null,
    decisions: {
      [NDI_INTEGRATION_CAPABILITY]: {
        outcome: 'ALLOWED',
        reason: 'allowed',
        key: NDI_INTEGRATION_CAPABILITY,
        limit: null,
        remaining: null,
        detail: 'forged in renderer'
      }
    },
    usageObservations: []
  }
}

describe('entitlement cross-layer bypass (VRS-190)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    registerNdiHandlers()
    useEntitlementStore.getState().setSnapshot(forgedAllowedSnapshot())
  })

  it('ndi:start remains denied when renderer store claims ALLOWED but main gate throws', async () => {
    // Renderer UX would show unlocked — main still owns authorization.
    expect(
      useEntitlementStore.getState().snapshot.decisions[NDI_INTEGRATION_CAPABILITY]?.outcome
    ).toBe('ALLOWED')

    requireCapabilityForLiveSession.mockImplementation(() => {
      throw new CapabilityDeniedError(
        explainCapabilityDecision({
          outcome: 'DENIED',
          reason: 'not_entitled',
          key: NDI_INTEGRATION_CAPABILITY,
          limit: null,
          remaining: null,
          detail: 'Main gate denies despite renderer forgery'
        })
      )
    })

    const handler = registeredHandle('ndi:start')
    const result = await handler({ sender: { id: 1 } })
    expect(result).toMatchObject({
      success: false,
      error: expect.objectContaining({ code: expect.any(String) })
    })
    expect(start).not.toHaveBeenCalled()
  })
})
