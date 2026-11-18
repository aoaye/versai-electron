const handleHandlers = new Map<string, (...args: unknown[]) => Promise<unknown>>()
const onHandlers = new Map<string, (...args: unknown[]) => void>()

jest.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => {
      handleHandlers.set(channel, fn)
    },
    on: (channel: string, fn: (...args: unknown[]) => void) => {
      onHandlers.set(channel, fn)
    }
  }
}))

import { registerOperatorBusHandlers } from '../../../src/main/ipc/handlers/operatorBus'
import {
  clearPendingRendererDispatchesForTests,
  dispatchCommandToRenderer,
  getSyncedProductionState,
  resetSyncedProductionStateForTests,
  setAsyncRendererCommandDispatcher,
  setRendererWindowProvider,
  setSyncRendererCommandExecutor
} from '../../../src/main/localControl/rendererCommandBridge'
import { successFromDomainAction } from '../../../src/shared/productionControl/results'

describe('operatorBus IPC handlers & rendererCommandBridge', () => {
  beforeEach(() => {
    handleHandlers.clear()
    onHandlers.clear()
    resetSyncedProductionStateForTests()
    setSyncRendererCommandExecutor(null)
    setAsyncRendererCommandDispatcher(null)
    clearPendingRendererDispatchesForTests()
    setRendererWindowProvider(null)
    registerOperatorBusHandlers()
  })

  it('updates synced production state via operatorBus:syncState', async () => {
    const sync = handleHandlers.get('operatorBus:syncState')!
    const res = (await sync({}, { liveItemId: 'item-9', outputMode: 'blackout' })) as {
      success: boolean
    }
    expect(res.success).toBe(true)
    expect(getSyncedProductionState()).toMatchObject({
      liveItemId: 'item-9',
      outputMode: 'blackout'
    })
  })

  it('dispatches to RendererDispatchTarget, ignores malformed results, and resolves valid results', async () => {
    const sent: Array<{ requestId: string }> = []
    setRendererWindowProvider(() => ({
      isDestroyed: () => false,
      webContents: {
        isDestroyed: () => false,
        send: (_channel: string, payload: unknown) => {
          sent.push(payload as { requestId: string })
        }
      }
    }))

    const pending = dispatchCommandToRenderer(
      {
        commandId: 'live.take',
        params: {},
        target: { kind: 'none', id: null },
        idempotencyKey: null,
        correlationId: 'corr-ipc',
        source: 'local_api',
        issuedAtMs: Date.now(),
        cancelTokenId: null
      },
      500
    )

    expect(sent).toHaveLength(1)
    const requestId = sent[0]!.requestId
    const onResult = onHandlers.get('operatorBus:result')!

    // Malformed result must be ignored without throwing or resolving prematurely.
    onResult({}, { requestId, result: null })
    onResult({}, { requestId, result: { invalid: true } })

    const valid = successFromDomainAction({
      commandId: 'live.take',
      correlationId: 'corr-ipc',
      idempotencyKey: null,
      domainAction: 'take',
      detail: 'executed:ui',
      completedAtMs: Date.now()
    })
    onResult({}, { requestId, result: valid })

    await expect(pending).resolves.toEqual(valid)
  })

  it('returns timeoutFailure when renderer does not respond in time', async () => {
    setRendererWindowProvider(() => ({
      isDestroyed: () => false,
      webContents: {
        isDestroyed: () => false,
        send: jest.fn()
      }
    }))

    const res = await dispatchCommandToRenderer(
      {
        commandId: 'live.next',
        params: {},
        target: { kind: 'none', id: null },
        idempotencyKey: null,
        correlationId: 'corr-timeout',
        source: 'local_api',
        issuedAtMs: Date.now(),
        cancelTokenId: null
      },
      20
    )
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.kind).toBe('timeout')
      expect(res.code).toBe('timeout')
    }
  })
})
