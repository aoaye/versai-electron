import type {
  ProductionCommandFailure,
  ProductionCommandId,
  ProductionCommandResult,
  ProductionCommandSuccess,
  ProductionDomainAction,
  ProductionFailureKind
} from './types'

export function productionFailure(
  partial: Omit<ProductionCommandFailure, 'ok'>
): ProductionCommandFailure {
  return { ok: false, ...partial }
}

export function productionSuccess(
  partial: Omit<ProductionCommandSuccess, 'ok'>
): ProductionCommandSuccess {
  return { ok: true, ...partial }
}

const FAILURE_KINDS: readonly ProductionFailureKind[] = [
  'validation',
  'capability',
  'target',
  'state',
  'rate',
  'timeout',
  'cancellation',
  'internal'
] as const

export function isProductionFailureKind(value: string): value is ProductionFailureKind {
  return (FAILURE_KINDS as readonly string[]).includes(value)
}

export function failureKindFromCapabilityDenied(): ProductionFailureKind {
  return 'capability'
}

export function describeFailureKinds(): readonly ProductionFailureKind[] {
  return FAILURE_KINDS
}

export function replayedSuccess(
  prior: ProductionCommandResult,
  correlationId: string,
  completedAtMs: number
): ProductionCommandResult {
  if (!prior.ok) {
    return {
      ...prior,
      correlationId,
      completedAtMs
    }
  }
  return {
    ...prior,
    correlationId,
    replayed: true,
    completedAtMs
  }
}

export function successFromDomainAction(input: {
  commandId: ProductionCommandId
  correlationId: string
  idempotencyKey: string | null
  domainAction: ProductionDomainAction
  detail: string
  completedAtMs: number
  replayed?: boolean
}): ProductionCommandSuccess {
  return productionSuccess({
    commandId: input.commandId,
    correlationId: input.correlationId,
    idempotencyKey: input.idempotencyKey,
    replayed: input.replayed === true,
    domainAction: input.domainAction,
    detail: input.detail,
    completedAtMs: input.completedAtMs
  })
}

export function timeoutFailure(input: {
  commandId: ProductionCommandId
  correlationId: string
  idempotencyKey: string | null
  completedAtMs: number
  message?: string
}): ProductionCommandFailure {
  return productionFailure({
    commandId: input.commandId,
    correlationId: input.correlationId,
    idempotencyKey: input.idempotencyKey,
    kind: 'timeout',
    code: 'timeout',
    message: input.message ?? 'Command timed out',
    completedAtMs: input.completedAtMs
  })
}

export function internalFailure(input: {
  commandId: ProductionCommandId
  correlationId: string
  idempotencyKey: string | null
  completedAtMs: number
  message?: string
}): ProductionCommandFailure {
  return productionFailure({
    commandId: input.commandId,
    correlationId: input.correlationId,
    idempotencyKey: input.idempotencyKey,
    kind: 'internal',
    code: 'internal_error',
    message: input.message ?? 'Internal command failure',
    completedAtMs: input.completedAtMs
  })
}
