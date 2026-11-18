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
import { getCueSchedulerService } from '../timecodeCues/cueSchedulerService'
import { dispatchCommandToRenderer, getSyncRendererCommandExecutor } from './rendererCommandBridge'
import { getProductionStateSnapshot } from './stateProvider'
import { isCapabilityAllowedForLiveSession } from '../entitlements/capabilityGate'
import { LIGHTING_INTEGRATION_CAPABILITY } from '../../shared/lightingControl'
import { TIMECODE_CUES_INTEGRATION_CAPABILITY } from '../../shared/timecodeCues'
import { nowServiceUs } from '../../db/serviceClock'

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

/** Merge live lighting + cue status into the production snapshot for validate/feedback. */
export function getEnrichedProductionStateSnapshot(): ProductionStateSnapshot {
  const base = getProductionStateSnapshot()
  const lighting = getLightingControlService().getStatusContribution()
  const cues = getCueSchedulerService().getStatusContribution()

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

  const existingCueCap = base.capabilityAllowed['integration.timecode_cues']
  let cueAllowed = existingCueCap === true
  if (typeof existingCueCap !== 'boolean') {
    try {
      cueAllowed = isCapabilityAllowedForLiveSession(TIMECODE_CUES_INTEGRATION_CAPABILITY)
    } catch {
      cueAllowed = false
    }
  }

  let serviceTimeUs = base.serviceTimeUs
  try {
    const live = nowServiceUs()
    if (live != null) serviceTimeUs = live
  } catch {
    // Clock unavailable — keep base snapshot value.
  }

  return {
    ...base,
    serviceTimeUs,
    lightingArmed: lighting.lightingArmed,
    lightingPhase: lighting.lightingPhase,
    lightingLastError: lighting.lightingLastError,
    cueArmed: cues.cueArmed,
    cuePhase: cues.cuePhase,
    cueLastError: cues.cueLastError,
    capabilityAllowed: {
      ...base.capabilityAllowed,
      'integration.lighting': lightingAllowed,
      'integration.timecode_cues': cueAllowed
    }
  }
}

/**
 * Validate via VRS-230 then execute.
 * lighting.* → LightingControlService; cue.* → CueSchedulerService; others stubbed.
 * mode 'dry_run' (VRS-237): full validation, no lighting/cue/MIDI side-effect executors.
 */
export function executeLocalControlCommand(
  request: ProductionCommandRequest,
  options?: { mode?: 'live' | 'dry_run' }
): ProductionCommandResult {
  const mode = options?.mode ?? 'live'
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

  if (mode === 'dry_run') {
    const result = successFromDomainAction({
      commandId: request.commandId,
      correlationId: request.correlationId,
      idempotencyKey: request.idempotencyKey,
      domainAction: validated.definition.domainAction,
      detail: 'dry_run_would_execute',
      completedAtMs: Date.now()
    })
    // Do not remember dry-run in the live idempotency cache.
    return result
  }

  if (request.commandId.startsWith('lighting.')) {
    const result = getLightingControlService().executeValidated(request, validated.definition)
    rememberIdempotentResult(idempotency, request, result)
    return result
  }

  if (request.commandId.startsWith('cue.')) {
    const result = getCueSchedulerService().executeValidated(request, validated.definition)
    rememberIdempotentResult(idempotency, request, result)
    return result
  }

  const syncExecutor = getSyncRendererCommandExecutor()
  if (syncExecutor) {
    const result = syncExecutor(request)
    rememberIdempotentResult(idempotency, request, result)
    return result
  }

  return productionFailure({
    commandId: request.commandId,
    correlationId: request.correlationId,
    idempotencyKey: request.idempotencyKey,
    kind: 'state',
    code: 'command_not_wired',
    message: `Command ${request.commandId} requires an active renderer command bus`,
    completedAtMs: Date.now()
  })
}

export async function executeLocalControlCommandAsync(
  request: ProductionCommandRequest,
  options?: { mode?: 'live' | 'dry_run' }
): Promise<ProductionCommandResult> {
  const mode = options?.mode ?? 'live'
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

  if (mode === 'dry_run') {
    return successFromDomainAction({
      commandId: request.commandId,
      correlationId: request.correlationId,
      idempotencyKey: request.idempotencyKey,
      domainAction: validated.definition.domainAction,
      detail: 'dry_run_would_execute',
      completedAtMs: Date.now()
    })
  }

  if (request.commandId.startsWith('lighting.')) {
    const result = getLightingControlService().executeValidated(request, validated.definition)
    rememberIdempotentResult(idempotency, request, result)
    return result
  }

  if (request.commandId.startsWith('cue.')) {
    const result = getCueSchedulerService().executeValidated(request, validated.definition)
    rememberIdempotentResult(idempotency, request, result)
    return result
  }

  const result = await dispatchCommandToRenderer(request)
  if (result.ok) {
    rememberIdempotentResult(idempotency, request, result)
  }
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
