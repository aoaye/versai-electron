import { isCoreFreeCapabilityKey } from '../capabilities/coreBaseline'
import { ProductionIdempotencyCache } from './idempotency'
import { getProductionCommand } from './registry'
import { productionFailure, replayedSuccess } from './results'
import { resolveProductionTarget } from './targets'
import type {
  ProductionCommandDefinition,
  ProductionCommandRequest,
  ProductionCommandResult,
  ProductionControlRegistry,
  ProductionParamField,
  ProductionStateSnapshot
} from './types'

function validateParams(
  fields: readonly ProductionParamField[],
  params: Readonly<Record<string, unknown>>
): { ok: true } | { ok: false; code: string; message: string } {
  for (const field of fields) {
    const value = params[field.name]
    if (value === undefined || value === null) {
      if (field.required) {
        return {
          ok: false,
          code: 'param_required',
          message: `Missing required parameter ${field.name}`
        }
      }
      continue
    }
    if (field.type === 'string' && typeof value !== 'string') {
      return {
        ok: false,
        code: 'param_type',
        message: `Parameter ${field.name} must be a string`
      }
    }
    if (field.type === 'number' && typeof value !== 'number') {
      return {
        ok: false,
        code: 'param_type',
        message: `Parameter ${field.name} must be a number`
      }
    }
    if (field.type === 'boolean' && typeof value !== 'boolean') {
      return {
        ok: false,
        code: 'param_type',
        message: `Parameter ${field.name} must be a boolean`
      }
    }
    if (field.type === 'enum') {
      if (typeof value !== 'string' || !field.enumValues?.includes(value)) {
        return {
          ok: false,
          code: 'param_enum',
          message: `Parameter ${field.name} must be one of ${(field.enumValues ?? []).join(', ')}`
        }
      }
    }
  }
  for (const key of Object.keys(params)) {
    if (!fields.some((field) => field.name === key)) {
      return {
        ok: false,
        code: 'param_unknown',
        message: `Unknown parameter ${key}`
      }
    }
  }
  return { ok: true }
}

export interface ValidateCommandOptions {
  registry: ProductionControlRegistry
  request: ProductionCommandRequest
  snapshot: ProductionStateSnapshot
  idempotency?: ProductionIdempotencyCache
  /** Cancelled token ids known to the session. */
  cancelledTokens?: ReadonlySet<string>
  /** Optional rate-limit signal from transport. */
  rateLimited?: boolean
  nowMs?: number
}

/**
 * Pure request validation + idempotency lookup.
 * Does not mutate application stores — executors in later tickets call domain APIs.
 */
export function validateProductionCommandRequest(
  options: ValidateCommandOptions
): ProductionCommandResult | { ok: true; definition: ProductionCommandDefinition } {
  const {
    registry,
    request,
    snapshot,
    idempotency,
    cancelledTokens,
    rateLimited = false,
    nowMs = Date.now()
  } = options

  const definition = getProductionCommand(registry, request.commandId)
  if (!definition) {
    return productionFailure({
      commandId: request.commandId,
      correlationId: request.correlationId,
      idempotencyKey: request.idempotencyKey,
      kind: 'validation',
      code: 'unknown_command',
      message: `Unknown command ${request.commandId}`,
      completedAtMs: nowMs
    })
  }

  if (request.cancelTokenId && cancelledTokens?.has(request.cancelTokenId)) {
    return productionFailure({
      commandId: request.commandId,
      correlationId: request.correlationId,
      idempotencyKey: request.idempotencyKey,
      kind: 'cancellation',
      code: 'cancelled',
      message: 'Command cancelled before execution',
      completedAtMs: nowMs
    })
  }

  if (rateLimited) {
    return productionFailure({
      commandId: request.commandId,
      correlationId: request.correlationId,
      idempotencyKey: request.idempotencyKey,
      kind: 'rate',
      code: 'rate_limited',
      message: 'Command rate limited',
      completedAtMs: nowMs
    })
  }

  if (definition.idempotency === 'required' && !request.idempotencyKey) {
    return productionFailure({
      commandId: request.commandId,
      correlationId: request.correlationId,
      idempotencyKey: null,
      kind: 'validation',
      code: 'idempotency_key_required',
      message: `Command ${definition.id} requires an idempotencyKey`,
      completedAtMs: nowMs
    })
  }

  if (request.idempotencyKey && idempotency) {
    const prior = idempotency.get(definition.id, request.idempotencyKey)
    if (prior) {
      return replayedSuccess(prior, request.correlationId, nowMs)
    }
  }

  const paramsCheck = validateParams(definition.params, request.params)
  if (!paramsCheck.ok) {
    return productionFailure({
      commandId: request.commandId,
      correlationId: request.correlationId,
      idempotencyKey: request.idempotencyKey,
      kind: 'validation',
      code: paramsCheck.code,
      message: paramsCheck.message,
      completedAtMs: nowMs
    })
  }

  const targetCheck = resolveProductionTarget(request.target, definition.targetKinds, snapshot)
  if (!targetCheck.ok) {
    return productionFailure({
      commandId: request.commandId,
      correlationId: request.correlationId,
      idempotencyKey: request.idempotencyKey,
      kind: targetCheck.failure.kind,
      code: targetCheck.failure.code,
      message: targetCheck.failure.message,
      completedAtMs: nowMs
    })
  }

  const allowed = snapshot.capabilityAllowed[definition.capabilityKey]
  if (allowed !== true) {
    return productionFailure({
      commandId: request.commandId,
      correlationId: request.correlationId,
      idempotencyKey: request.idempotencyKey,
      kind: 'capability',
      code: allowed === false ? 'capability_denied' : 'capability_unknown',
      message:
        allowed === false
          ? `Capability ${definition.capabilityKey} denied`
          : `Capability ${definition.capabilityKey} not present in snapshot`,
      completedAtMs: nowMs
    })
  }

  if (
    request.source !== 'manual' &&
    !snapshot.automationAvailable &&
    !isCoreFreeCapabilityKey(definition.capabilityKey)
  ) {
    return productionFailure({
      commandId: request.commandId,
      correlationId: request.correlationId,
      idempotencyKey: request.idempotencyKey,
      kind: 'state',
      code: 'automation_unavailable',
      message: 'Automation transports are degraded',
      completedAtMs: nowMs
    })
  }

  return { ok: true, definition }
}

/**
 * Record a completed result into the idempotency cache when a key was supplied.
 */
export function rememberIdempotentResult(
  cache: ProductionIdempotencyCache,
  request: ProductionCommandRequest,
  result: ProductionCommandResult
): void {
  if (!request.idempotencyKey) return
  if (result.ok && result.replayed) return
  cache.set(request.commandId, request.idempotencyKey, result)
}
