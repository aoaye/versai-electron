import { randomUUID } from 'crypto'
import type {
  ProductionCommandRequest,
  ProductionCommandResult,
  ProductionStateSnapshot
} from '../../shared/productionControl'
import { productionFailure, timeoutFailure } from '../../shared/productionControl/results'

export interface RendererDispatchTarget {
  isDestroyed: () => boolean
  webContents: {
    isDestroyed: () => boolean
    send: (channel: string, payload: unknown) => void
  }
}

export type RendererWindowProvider = () => RendererDispatchTarget | null

export type SyncRendererCommandExecutor = (
  request: ProductionCommandRequest
) => ProductionCommandResult

export type AsyncRendererCommandDispatcher = (
  request: ProductionCommandRequest
) => Promise<ProductionCommandResult>

interface PendingDispatch {
  request: ProductionCommandRequest
  resolve: (result: ProductionCommandResult) => void
  timer: ReturnType<typeof setTimeout>
}

let syncedProductionState: Partial<ProductionStateSnapshot> = {}
let syncExecutor: SyncRendererCommandExecutor | null = null
let asyncDispatcher: AsyncRendererCommandDispatcher | null = null
let windowProvider: RendererWindowProvider = () => null
const pendingDispatches = new Map<string, PendingDispatch>()

export function setRendererWindowProvider(provider: RendererWindowProvider | null): void {
  windowProvider = provider ?? (() => null)
}

const DEFAULT_DISPATCH_TIMEOUT_MS = 2000

export function updateSyncedProductionState(patch: Partial<ProductionStateSnapshot>): void {
  syncedProductionState = {
    ...syncedProductionState,
    ...patch,
    atMs: Date.now()
  }
}

export function getSyncedProductionState(): Partial<ProductionStateSnapshot> {
  return syncedProductionState
}

export function resetSyncedProductionStateForTests(): void {
  syncedProductionState = {}
}

export function setSyncRendererCommandExecutor(executor: SyncRendererCommandExecutor | null): void {
  syncExecutor = executor
}

export function getSyncRendererCommandExecutor(): SyncRendererCommandExecutor | null {
  return syncExecutor
}

export function setAsyncRendererCommandDispatcher(
  dispatcher: AsyncRendererCommandDispatcher | null
): void {
  asyncDispatcher = dispatcher
}

export function resolveRendererCommandResult(
  requestId: string,
  result: ProductionCommandResult
): boolean {
  const pending = pendingDispatches.get(requestId)
  if (!pending) return false
  clearTimeout(pending.timer)
  pendingDispatches.delete(requestId)
  pending.resolve(result)
  return true
}

export function clearPendingRendererDispatchesForTests(): void {
  for (const pending of pendingDispatches.values()) {
    clearTimeout(pending.timer)
  }
  pendingDispatches.clear()
}

export async function dispatchCommandToRenderer(
  request: ProductionCommandRequest,
  timeoutMs = DEFAULT_DISPATCH_TIMEOUT_MS
): Promise<ProductionCommandResult> {
  if (syncExecutor) {
    return syncExecutor(request)
  }
  if (asyncDispatcher) {
    return asyncDispatcher(request)
  }

  let win: RendererDispatchTarget | null = null
  try {
    win = windowProvider()
  } catch {
    win = null
  }

  if (!win || win.isDestroyed() || win.webContents.isDestroyed()) {
    return productionFailure({
      commandId: request.commandId,
      correlationId: request.correlationId,
      idempotencyKey: request.idempotencyKey,
      kind: 'state',
      code: 'renderer_unavailable',
      message: 'Renderer command bus is not ready',
      completedAtMs: Date.now()
    })
  }

  const requestId = randomUUID()
  return new Promise<ProductionCommandResult>((resolve) => {
    const timer = setTimeout(() => {
      pendingDispatches.delete(requestId)
      resolve(
        timeoutFailure({
          commandId: request.commandId,
          correlationId: request.correlationId,
          idempotencyKey: request.idempotencyKey,
          completedAtMs: Date.now(),
          message: `Renderer command ${request.commandId} timed out`
        })
      )
    }, timeoutMs)

    pendingDispatches.set(requestId, { request, resolve, timer })
    win.webContents.send('operatorBus:dispatch', { requestId, request })
  })
}
