import {
  buildProductionControlRegistry,
  deriveProductionFeedback,
  getProductionQuery,
  ProductionIdempotencyCache,
  rememberIdempotentResult,
  successFromDomainAction,
  validateProductionCommandRequest,
  type ProductionCommandRequest,
  type ProductionCommandResult
} from '../../shared/productionControl'
import { productionFailure } from '../../shared/productionControl/results'
import { getProductionStateSnapshot } from './stateProvider'

const registry = buildProductionControlRegistry()
const idempotency = new ProductionIdempotencyCache()

export function getLocalControlRegistry(): ReturnType<typeof buildProductionControlRegistry> {
  return registry
}

export function getLocalControlIdempotencyCache(): ProductionIdempotencyCache {
  return idempotency
}

export function resetLocalControlIdempotencyForTests(): void {
  idempotency.clear()
}

/**
 * Validate via VRS-230 then stub execution (no store mutation).
 * Queries resolve from the injectable state snapshot.
 */
export function executeLocalControlCommand(
  request: ProductionCommandRequest
): ProductionCommandResult {
  const snapshot = getProductionStateSnapshot()
  const validated = validateProductionCommandRequest({
    registry,
    request,
    snapshot,
    idempotency
  })
  if (!('definition' in validated)) {
    return validated
  }

  const result = successFromDomainAction({
    commandId: request.commandId,
    correlationId: request.correlationId,
    idempotencyKey: request.idempotencyKey,
    domainAction: validated.definition.domainAction,
    detail: 'accepted_not_wired',
    completedAtMs: Date.now()
  })
  // Stub: do not mutate Live. Callers still get validated + idempotent results.
  rememberIdempotentResult(idempotency, request, result)
  return result
}

export function executeLocalControlQuery(queryId: string):
  | {
      ok: true
      values: Record<string, string | number | boolean | null>
    }
  | {
      ok: false
      result: ProductionCommandResult
    } {
  const definition = getProductionQuery(registry, queryId)
  if (!definition) {
    return {
      ok: false,
      result: productionFailure({
        commandId: queryId,
        correlationId: 'query',
        idempotencyKey: null,
        kind: 'validation',
        code: 'unknown_query',
        message: `Unknown query ${queryId}`,
        completedAtMs: Date.now()
      })
    }
  }
  const snapshot = getProductionStateSnapshot()
  const feedback = deriveProductionFeedback(registry.events, snapshot)
  const wanted = new Set(definition.feedbackIds)
  const values: Record<string, string | number | boolean | null> = {}
  for (const entry of feedback) {
    if (wanted.has(entry.eventId)) {
      values[entry.eventId] = entry.value
    }
  }
  return { ok: true, values }
}
