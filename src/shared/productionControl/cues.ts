import { assertServiceTimeUs, type ServiceTimeUs } from '../serviceClockMapping'
import type {
  ProductionCommandId,
  ProductionCue,
  ProductionCueTrigger,
  ProductionTargetRef
} from './types'

export type CueValidationResult =
  | { ok: true; cue: ProductionCue }
  | { ok: false; code: string; message: string }

function validateTrigger(trigger: ProductionCueTrigger): CueValidationResult | null {
  if (trigger.kind === 'service_time') {
    try {
      assertServiceTimeUs(trigger.serviceUs)
    } catch {
      return {
        ok: false,
        code: 'cue_invalid_service_time',
        message: 'Cue service_time trigger must be a non-negative integer ServiceTimeUs'
      }
    }
    return null
  }

  if (trigger.kind === 'mapped_external') {
    if (!trigger.observationId || trigger.observationId.length === 0) {
      return {
        ok: false,
        code: 'cue_missing_observation',
        message: 'Mapped external cue requires an observationId'
      }
    }
    try {
      assertServiceTimeUs(trigger.mappedServiceUs)
      assertServiceTimeUs(trigger.uncertaintyUs)
    } catch {
      return {
        ok: false,
        code: 'cue_invalid_mapped_time',
        message: 'Mapped external cue times must be valid ServiceTimeUs values'
      }
    }
    return null
  }

  return {
    ok: false,
    code: 'cue_unknown_trigger',
    message: 'Unknown cue trigger kind'
  }
}

/**
 * Validate a cue contract. Does not schedule or fire — execution is VRS-236.
 * External mapped time is an observation only; it is never clock authority.
 */
export function validateProductionCue(input: {
  id: string
  title: string
  commandId: ProductionCommandId
  params?: Readonly<Record<string, unknown>>
  target?: ProductionTargetRef
  trigger: ProductionCueTrigger
  armState?: ProductionCue['armState']
  idempotencyKey: string
  knownCommandIds: ReadonlySet<string>
}): CueValidationResult {
  if (!input.id || input.id.length === 0) {
    return { ok: false, code: 'cue_id_required', message: 'Cue id is required' }
  }
  if (!input.idempotencyKey || input.idempotencyKey.length === 0) {
    return {
      ok: false,
      code: 'cue_idempotency_required',
      message: 'Cue idempotencyKey is required so armed fire cannot duplicate'
    }
  }
  if (!input.knownCommandIds.has(input.commandId)) {
    return {
      ok: false,
      code: 'cue_unknown_command',
      message: `Cue references unknown command ${input.commandId}`
    }
  }

  const triggerError = validateTrigger(input.trigger)
  if (triggerError) return triggerError

  const cue: ProductionCue = {
    id: input.id,
    title: input.title,
    commandId: input.commandId,
    params: input.params ?? {},
    target: input.target ?? { kind: 'none', id: null },
    trigger: input.trigger,
    armState: input.armState ?? 'disarmed',
    idempotencyKey: input.idempotencyKey
  }
  return { ok: true, cue }
}

/** Whether a cue's mapped/service trigger is due at the given service time. */
export function isCueDue(cue: ProductionCue, serviceUs: ServiceTimeUs): boolean {
  assertServiceTimeUs(serviceUs)
  if (cue.armState !== 'armed') return false
  if (cue.trigger.kind === 'service_time') {
    return serviceUs >= cue.trigger.serviceUs
  }
  return serviceUs >= cue.trigger.mappedServiceUs
}

/**
 * Explicit invariant: external observations never become the authoritative clock.
 * Callers must convert via VRS-174 mapping before comparing to service time.
 * A mapped_external trigger that omits mappedServiceUs is invalid — validateProductionCue enforces that.
 */
export function cueTriggerUsesServiceTimeAuthority(trigger: ProductionCueTrigger): boolean {
  if (trigger.kind === 'service_time') return true
  // Mapped external is only usable after conversion to service time; the observation id alone is not authority.
  return typeof trigger.mappedServiceUs === 'number'
}
