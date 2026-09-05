import { assertServiceTimeUs } from '../serviceClockMapping'
import type { ProductionCueTrigger, ProductionTargetRef } from '../productionControl/types'
import type {
  CueCatchUpPolicy,
  CueLatePolicy,
  CueLossPolicy,
  CueSeekPolicy,
  CueSequence,
  CueSequenceCue,
  TimecodeCuesProfile
} from './types'
import { emptyTimecodeCuesProfile, TIMECODE_CUES_PROFILE_VERSION } from './types'

export type CueValidationFailure = {
  code: string
  message: string
}

const LATE_POLICIES: ReadonlySet<string> = new Set(['fire_within_grace', 'skip', 'cancel'])
const SEEK_POLICIES: ReadonlySet<string> = new Set(['suppress_refire'])
const LOSS_POLICIES: ReadonlySet<string> = new Set(['suspend_sequence'])

export function validateTrigger(trigger: ProductionCueTrigger): CueValidationFailure | null {
  if (trigger.kind === 'service_time') {
    try {
      assertServiceTimeUs(trigger.serviceUs)
    } catch {
      return { code: 'invalid_service_time', message: 'serviceUs must be a non-negative integer' }
    }
    return null
  }
  if (trigger.kind === 'mapped_external') {
    if (!trigger.observationId) {
      return { code: 'missing_observation', message: 'observationId is required' }
    }
    try {
      assertServiceTimeUs(trigger.mappedServiceUs)
      assertServiceTimeUs(trigger.uncertaintyUs)
    } catch {
      return {
        code: 'invalid_mapped_time',
        message: 'mappedServiceUs and uncertaintyUs must be valid ServiceTimeUs values'
      }
    }
    return null
  }
  return { code: 'unknown_trigger', message: 'Unknown cue trigger kind' }
}

export function validateCueSequenceCue(cue: CueSequenceCue): CueValidationFailure | null {
  if (!cue.id) return { code: 'cue_id_required', message: 'Cue id is required' }
  if (!cue.idempotencyKey) {
    return { code: 'idempotency_required', message: 'idempotencyKey is required' }
  }
  if (!cue.commandId) {
    return { code: 'command_required', message: 'commandId is required' }
  }
  if (!LATE_POLICIES.has(cue.latePolicy)) {
    return { code: 'late_policy_unknown', message: `Unknown latePolicy ${cue.latePolicy}` }
  }
  if (!SEEK_POLICIES.has(cue.seekPolicy)) {
    return { code: 'seek_policy_unknown', message: `Unknown seekPolicy ${cue.seekPolicy}` }
  }
  if (!LOSS_POLICIES.has(cue.lossPolicy)) {
    return { code: 'loss_policy_unknown', message: `Unknown lossPolicy ${cue.lossPolicy}` }
  }
  if (cue.catchUpPolicy !== 'none') {
    return { code: 'catch_up_unsupported', message: 'MVP catch-up policy must be none' }
  }
  try {
    assertServiceTimeUs(cue.graceUs)
  } catch {
    return { code: 'grace_invalid', message: 'graceUs must be a valid ServiceTimeUs' }
  }
  return validateTrigger(cue.trigger)
}

export function validateCueSequence(sequence: CueSequence): CueValidationFailure | null {
  if (!sequence.sequenceId) {
    return { code: 'sequence_id_required', message: 'sequenceId is required' }
  }
  const ids = new Set<string>()
  for (const cue of sequence.cues) {
    if (ids.has(cue.id)) {
      return { code: 'duplicate_cue', message: `Duplicate cue id ${cue.id}` }
    }
    ids.add(cue.id)
    const err = validateCueSequenceCue(cue)
    if (err) return err
  }
  return null
}

export function defaultPolicies(): {
  latePolicy: CueLatePolicy
  seekPolicy: CueSeekPolicy
  lossPolicy: CueLossPolicy
  catchUpPolicy: CueCatchUpPolicy
  graceUs: number
} {
  return {
    latePolicy: 'fire_within_grace',
    seekPolicy: 'suppress_refire',
    lossPolicy: 'suspend_sequence',
    catchUpPolicy: 'none',
    graceUs: 100_000 // 100 ms
  }
}

export function makeSequenceCue(
  partial: Partial<CueSequenceCue> &
    Pick<CueSequenceCue, 'id' | 'commandId' | 'trigger' | 'idempotencyKey'>
): CueSequenceCue {
  const defaults = defaultPolicies()
  const target: ProductionTargetRef = partial.target ?? { kind: 'none', id: null }
  return {
    id: partial.id,
    title: partial.title ?? partial.id,
    commandId: partial.commandId,
    params: partial.params ?? {},
    target,
    trigger: partial.trigger,
    armState: partial.armState ?? 'disarmed',
    idempotencyKey: partial.idempotencyKey,
    latePolicy: partial.latePolicy ?? defaults.latePolicy,
    seekPolicy: partial.seekPolicy ?? defaults.seekPolicy,
    lossPolicy: partial.lossPolicy ?? defaults.lossPolicy,
    graceUs: partial.graceUs ?? defaults.graceUs,
    catchUpPolicy: partial.catchUpPolicy ?? defaults.catchUpPolicy
  }
}

/** Best-effort migrate; invalid entries dropped; disk content otherwise preserved. */
export function migrateTimecodeCuesProfile(raw: unknown): TimecodeCuesProfile {
  const empty = emptyTimecodeCuesProfile()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return empty
  const o = raw as Record<string, unknown>
  const sequencesRaw = Array.isArray(o.sequences) ? o.sequences : []
  const sequences: CueSequence[] = []

  for (const seqRaw of sequencesRaw) {
    if (!seqRaw || typeof seqRaw !== 'object') continue
    const s = seqRaw as Record<string, unknown>
    if (typeof s.sequenceId !== 'string' || !s.sequenceId) continue
    const cuesRaw = Array.isArray(s.cues) ? s.cues : []
    const cues: CueSequenceCue[] = []
    for (const cueRaw of cuesRaw) {
      const cue = migrateCue(cueRaw)
      if (cue) cues.push(cue)
    }
    // Never restore armed state from disk — reconnect/load must not auto-arm.
    sequences.push({
      sequenceId: s.sequenceId,
      title: typeof s.title === 'string' ? s.title : s.sequenceId,
      armed: false,
      armedServiceRunId: null,
      cues: cues.map((c) => ({
        ...c,
        armState: c.armState === 'cancelled' ? 'cancelled' : 'disarmed'
      }))
    })
  }

  return {
    version: TIMECODE_CUES_PROFILE_VERSION,
    enabled: o.enabled === true,
    sequences
  }
}

function migrateCue(raw: unknown): CueSequenceCue | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (typeof o.id !== 'string' || !o.id) return null
  if (typeof o.commandId !== 'string' || !o.commandId) return null
  if (typeof o.idempotencyKey !== 'string' || !o.idempotencyKey) return null
  const trigger = migrateTrigger(o.trigger)
  if (!trigger) return null
  const defaults = defaultPolicies()
  const latePolicy: CueLatePolicy = LATE_POLICIES.has(String(o.latePolicy))
    ? (o.latePolicy as CueLatePolicy)
    : defaults.latePolicy
  const seekPolicy: CueSeekPolicy = SEEK_POLICIES.has(String(o.seekPolicy))
    ? (o.seekPolicy as CueSeekPolicy)
    : defaults.seekPolicy
  const lossPolicy: CueLossPolicy = LOSS_POLICIES.has(String(o.lossPolicy))
    ? (o.lossPolicy as CueLossPolicy)
    : defaults.lossPolicy
  const graceUs =
    typeof o.graceUs === 'number' && Number.isFinite(o.graceUs) && o.graceUs >= 0
      ? Math.floor(o.graceUs)
      : defaults.graceUs

  const cue = makeSequenceCue({
    id: o.id,
    title: typeof o.title === 'string' ? o.title : o.id,
    commandId: o.commandId,
    params:
      o.params && typeof o.params === 'object' && !Array.isArray(o.params)
        ? (o.params as Record<string, unknown>)
        : {},
    target: migrateTarget(o.target),
    trigger,
    armState: 'disarmed',
    idempotencyKey: o.idempotencyKey,
    latePolicy,
    seekPolicy,
    lossPolicy,
    graceUs,
    catchUpPolicy: 'none'
  })
  return validateCueSequenceCue(cue) ? null : cue
}

function migrateTrigger(raw: unknown): ProductionCueTrigger | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (o.kind === 'service_time' && typeof o.serviceUs === 'number') {
    return { kind: 'service_time', serviceUs: Math.floor(o.serviceUs) }
  }
  if (
    o.kind === 'mapped_external' &&
    typeof o.observationId === 'string' &&
    typeof o.mappedServiceUs === 'number' &&
    typeof o.uncertaintyUs === 'number'
  ) {
    return {
      kind: 'mapped_external',
      observationId: o.observationId,
      mappedServiceUs: Math.floor(o.mappedServiceUs),
      uncertaintyUs: Math.floor(o.uncertaintyUs)
    }
  }
  return null
}

function migrateTarget(raw: unknown): ProductionTargetRef {
  if (!raw || typeof raw !== 'object') return { kind: 'none', id: null }
  const o = raw as Record<string, unknown>
  const kind = typeof o.kind === 'string' ? o.kind : 'none'
  const id = typeof o.id === 'string' ? o.id : null
  return { kind: kind as ProductionTargetRef['kind'], id }
}
