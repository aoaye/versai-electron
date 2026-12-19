import type {
  ProductionCommandId,
  ProductionCommandResult,
  ProductionCommandSource,
  ProductionTargetRef
} from '@shared/productionControl'
import {
  internalFailure,
  productionFailure,
  productionSuccess
} from '@shared/productionControl/results'

export type AppUiCommandId =
  | 'app.new_project'
  | 'app.open_project'
  | 'app.save_project'
  | 'app.check_updates'
  | 'app.open_help'
  | 'app.open_settings'
  | 'app.undo'
  | 'app.redo'

export type OperatorCommandId = ProductionCommandId | AppUiCommandId

export type OperatorCommandSource = ProductionCommandSource | 'keyboard' | 'menu' | 'ui'

export interface OperatorCommandDispatch {
  commandId: OperatorCommandId
  params?: Record<string, unknown>
  target?: ProductionTargetRef
  source: OperatorCommandSource
  correlationId?: string
  idempotencyKey?: string | null
}

export type OperatorCommandHandler = (
  command: OperatorCommandDispatch
) => Promise<void | ProductionCommandResult> | void | ProductionCommandResult

export interface OperatorCommandBus {
  registerHandler: (commandId: OperatorCommandId, handler: OperatorCommandHandler) => () => void
  registerHandlers: (
    handlers: Partial<Record<OperatorCommandId, OperatorCommandHandler>>
  ) => () => void
  dispatch: (command: OperatorCommandDispatch) => Promise<ProductionCommandResult>
  hasHandler: (commandId: OperatorCommandId) => boolean
  clear: () => void
}

function isProductionCommandResult(value: unknown): value is ProductionCommandResult {
  return Boolean(
    value &&
    typeof value === 'object' &&
    'ok' in value &&
    typeof (value as { ok: unknown }).ok === 'boolean'
  )
}

export function createOperatorCommandBus(): OperatorCommandBus {
  const handlers = new Map<OperatorCommandId, OperatorCommandHandler>()

  const registerHandler = (
    commandId: OperatorCommandId,
    handler: OperatorCommandHandler
  ): (() => void) => {
    handlers.set(commandId, handler)
    return () => {
      if (handlers.get(commandId) === handler) {
        handlers.delete(commandId)
      }
    }
  }

  const registerHandlers = (
    map: Partial<Record<OperatorCommandId, OperatorCommandHandler>>
  ): (() => void) => {
    const unsubs: Array<() => void> = []
    for (const [id, handler] of Object.entries(map)) {
      if (handler) {
        unsubs.push(registerHandler(id as OperatorCommandId, handler))
      }
    }
    return () => {
      for (const unsub of unsubs) unsub()
    }
  }

  const dispatch = async (command: OperatorCommandDispatch): Promise<ProductionCommandResult> => {
    const correlationId = command.correlationId ?? `${command.source}:${Date.now()}`
    const idempotencyKey = command.idempotencyKey ?? null
    const handler = handlers.get(command.commandId)
    if (!handler) {
      return productionFailure({
        commandId: command.commandId as ProductionCommandId,
        correlationId,
        idempotencyKey,
        kind: 'state',
        code: 'command_not_wired',
        message: `No handler registered for ${command.commandId}`,
        completedAtMs: Date.now()
      })
    }
    try {
      const result = await handler(command)
      if (isProductionCommandResult(result)) {
        return result
      }
      return productionSuccess({
        commandId: command.commandId as ProductionCommandId,
        correlationId,
        idempotencyKey,
        replayed: false,
        domainAction: null,
        detail: `executed:${command.source}`,
        completedAtMs: Date.now()
      })
    } catch (err) {
      return internalFailure({
        commandId: command.commandId as ProductionCommandId,
        correlationId,
        idempotencyKey,
        completedAtMs: Date.now(),
        message: err instanceof Error ? err.message : String(err)
      })
    }
  }

  return {
    registerHandler,
    registerHandlers,
    dispatch,
    hasHandler: (commandId) => handlers.has(commandId),
    clear: () => handlers.clear()
  }
}

export const operatorCommandBus = createOperatorCommandBus()
