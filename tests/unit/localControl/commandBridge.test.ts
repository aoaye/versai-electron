import {
  executeLocalControlCommand,
  executeLocalControlCommandAsync,
  resetLocalControlIdempotencyForTests
} from '../../../src/main/localControl/commandBridge'
import {
  clearPendingRendererDispatchesForTests,
  getSyncedProductionState,
  resetSyncedProductionStateForTests,
  setAsyncRendererCommandDispatcher,
  setSyncRendererCommandExecutor,
  updateSyncedProductionState
} from '../../../src/main/localControl/rendererCommandBridge'
import {
  emptyProductionStateSnapshot,
  setProductionStateProvider
} from '../../../src/main/localControl/stateProvider'
import { successFromDomainAction } from '../../../src/shared/productionControl/results'

describe('commandBridge + rendererCommandBridge', () => {
  beforeEach(() => {
    resetLocalControlIdempotencyForTests()
    resetSyncedProductionStateForTests()
    setSyncRendererCommandExecutor(null)
    setAsyncRendererCommandDispatcher(null)
    clearPendingRendererDispatchesForTests()
    setProductionStateProvider(() => ({
      ...emptyProductionStateSnapshot(),
      ...getSyncedProductionState()
    }))
  })

  it('never fakes accepted_not_wired for unwired commands in sync executeLocalControlCommand', () => {
    const res = executeLocalControlCommand({
      commandId: 'live.next',
      params: {},
      target: { kind: 'none', id: null },
      idempotencyKey: null,
      correlationId: 'c1',
      source: 'local_api',
      issuedAtMs: Date.now(),
      cancelTokenId: null
    })
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.code).toBe('command_not_wired')
    }
  })

  it('returns renderer_unavailable when async dispatch runs without a window or executor', async () => {
    const res = await executeLocalControlCommandAsync({
      commandId: 'live.next',
      params: {},
      target: { kind: 'none', id: null },
      idempotencyKey: null,
      correlationId: 'c2',
      source: 'local_api',
      issuedAtMs: Date.now(),
      cancelTokenId: null
    })
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.code).toBe('renderer_unavailable')
    }
  })

  it('routes async renderer commands through the registered dispatcher and preserves dry_run', async () => {
    updateSyncedProductionState({ liveItemId: 'item-1', liveSlideId: 'slide-1' })
    setAsyncRendererCommandDispatcher(async (req) =>
      successFromDomainAction({
        commandId: req.commandId,
        correlationId: req.correlationId,
        idempotencyKey: req.idempotencyKey,
        domainAction: 'next',
        detail: 'executed:renderer',
        completedAtMs: Date.now()
      })
    )

    const dry = await executeLocalControlCommandAsync(
      {
        commandId: 'live.next',
        params: {},
        target: { kind: 'none', id: null },
        idempotencyKey: null,
        correlationId: 'c3-dry',
        source: 'local_api',
        issuedAtMs: Date.now(),
        cancelTokenId: null
      },
      { mode: 'dry_run' }
    )
    expect(dry.ok).toBe(true)
    if (dry.ok) expect(dry.detail).toBe('dry_run_would_execute')

    const live = await executeLocalControlCommandAsync({
      commandId: 'live.next',
      params: {},
      target: { kind: 'none', id: null },
      idempotencyKey: null,
      correlationId: 'c3-live',
      source: 'local_api',
      issuedAtMs: Date.now(),
      cancelTokenId: null
    })
    expect(live.ok).toBe(true)
    if (live.ok) expect(live.detail).toBe('executed:renderer')
  })
})
