import {
  buildProductionControlRegistry,
  deriveProductionFeedback,
  getProductionQuery,
  ProductionIdempotencyCache,
  rememberIdempotentResult,
  successFromDomainAction,
  validateProductionCommandRequest,
  type ProductionCommandRequest,
  type ProductionCommandResult,
  type ProductionStateSnapshot
} from '../../shared/productionControl'
import { productionFailure } from '../../shared/productionControl/results'
import { getLightingControlService } from '../lightingControl/lightingControlService'
import { getProductionStateSnapshot } from './stateProvider'
import { isCapabilityAllowedForLiveSession } from '../entitlements/capabilityGate'
import { LIGHTING_INTEGRATION_CAPABILITY } from '../../shared/lightingControl'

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

/** Merge live lighting status into the production snapshot for validate/feedback. */
export function getEnrichedProductionStateSnapshot(): ProductionStateSnapshot {
  const base = getProductionStateSnapshot()
  const lighting = getLightingControlService().getStatusContribution()
  const existingLightingCap = base.capabilityAllowed['integration.lighting']
  let lightingAllowed = existingLightingCap === true
  if (typeof existingLightingCap !== 'boolean') {
    try {
      lightingAllowed = isCapabilityAllowedForLiveSession(LIGHTING_INTEGRATION_CAPABILITY)
    } catch {
      // Unit tests / early boot may lack Electron entitlements — fail closed.
      lightingAllowed = false
    }
  }
  return {
    ...base,
    lightingArmed: lighting.lightingArmed,
    lightingPhase: lighting.lightingPhase,
    lightingLastError: lighting.lightingLastError,
    capabilityAllowed: {
      ...base.capabilityAllowed,
      'integration.lighting': lightingAllowed
    }
  }
}

/**
 * Validate via VRS-230 then execute.
 * lighting.* commands are wired to LightingControlService; other commands remain stubbed.
 */
export function executeLocalControlCommand(
  request: ProductionCommandRequest
): ProductionCommandResult {
  const snapshot = getEnrichedProductionStateSnapshot()

  const validated = validateProductionCommandRequest({
    registry,
    request,
    snapshot,
    idempotency
  })
  if (!('definition' in validated)) {
    return validated
  }

  if (request.commandId.startsWith('lighting.')) {
    const result = getLightingControlService().executeValidated(request, validated.definition)
    rememberIdempotentResult(idempotency, request, result)
    return result
  }

  const result = successFromDomainAction({
    commandId: request.commandId,
    correlationId: request.correlationId,
    idempotencyKey: request.idempotencyKey,
    domainAction: validated.definition.domainAction,
    detail: 'accepted_not_wired',
    completedAtMs: Date.now()
  })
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
  const snapshot = getEnrichedProductionStateSnapshot()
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
