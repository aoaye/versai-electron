import { assertServiceTimeUs, type ServiceTimeUs } from '../serviceClockMapping'
import type {
  CueSequence,
  CueSequenceCue,
  CueSkipReason,
  CueTickResult,
  CueTickSkip
} from './types'

function triggerDueUs(cue: CueSequenceCue): ServiceTimeUs | null {
  if (cue.trigger.kind === 'service_time') {
    return cue.trigger.serviceUs
  }
  if (cue.trigger.kind === 'mapped_external') {
    return cue.trigger.mappedServiceUs
  }
  return null
}

/**
 * Pure cue evaluation for one scheduler tick.
 * Does not advance clocks, fire commands, or mutate the input sequence.
 * Catch-up policy is always `none` in MVP — overdue cues beyond grace are not burst-fired.
 */
export function evaluateCueTick(input: {
  sequence: CueSequence
  serviceUs: ServiceTimeUs
  nowMs: number
  suspended: boolean
  /**
   * Per-observation uncertainty for mapped_external cues.
   * Missing key or null value → conversion unavailable → suspend (fail closed).
   */
  mappedUncertaintyByObservationId?: Readonly<Record<string, ServiceTimeUs | null | undefined>>
}): CueTickResult {
  void input.nowMs
  assertServiceTimeUs(input.serviceUs)

  const fires: CueSequenceCue[] = []
  const skips: CueTickSkip[] = []
  const updatedCues: CueSequenceCue[] = []
  let suspend = false

  const pushSkip = (cueId: string, reason: CueSkipReason): void => {
    skips.push({ cueId, reason })
  }

  if (!input.sequence.armed) {
    for (const cue of input.sequence.cues) {
      pushSkip(cue.id, 'sequence_disarmed')
      updatedCues.push(cue)
    }
    return { fires, skips, suspend: false, updatedCues }
  }

  if (input.suspended) {
    for (const cue of input.sequence.cues) {
      pushSkip(cue.id, 'suspended')
      updatedCues.push(cue)
    }
    return { fires, skips, suspend: false, updatedCues }
  }

  for (const cue of input.sequence.cues) {
    if (cue.armState === 'fired') {
      pushSkip(cue.id, 'already_fired')
      updatedCues.push(cue)
      continue
    }
    if (cue.armState === 'cancelled') {
      pushSkip(cue.id, 'cancelled')
      updatedCues.push(cue)
      continue
    }
    if (cue.armState !== 'armed') {
      pushSkip(cue.id, 'sequence_disarmed')
      updatedCues.push(cue)
      continue
    }

    // Mapped external: fail closed on missing conversion or uncertainty beyond grace.
    if (cue.trigger.kind === 'mapped_external') {
      const map = input.mappedUncertaintyByObservationId
      const obsId = cue.trigger.observationId
      const hasKey = map != null && Object.prototype.hasOwnProperty.call(map, obsId)
      const uncertainty = hasKey ? map![obsId] : undefined
      if (!hasKey || uncertainty == null) {
        suspend = true
        pushSkip(cue.id, 'mapped_missing')
        updatedCues.push(cue)
        // lossPolicy suspend_sequence — stop evaluating further for this tick's fire set
        continue
      }
      const unc = assertServiceTimeUs(uncertainty)
      const triggerUnc = assertServiceTimeUs(cue.trigger.uncertaintyUs)
      const effectiveUnc = Math.max(unc, triggerUnc) as ServiceTimeUs
      if (effectiveUnc > cue.graceUs) {
        suspend = true
        pushSkip(cue.id, 'mapped_uncertain')
        updatedCues.push(cue)
        continue
      }
    }

    const dueUs = triggerDueUs(cue)
    if (dueUs == null) {
      pushSkip(cue.id, 'not_due')
      updatedCues.push(cue)
      continue
    }

    const serviceUs = input.serviceUs
    if (serviceUs < dueUs) {
      pushSkip(cue.id, 'not_due')
      updatedCues.push(cue)
      continue
    }

    const lateBy = serviceUs - dueUs
    if (lateBy > cue.graceUs) {
      // Catch-up is none — do not fire overdue cues outside grace.
      if (cue.catchUpPolicy !== 'none') {
        pushSkip(cue.id, 'catch_up_none')
        updatedCues.push(cue)
        continue
      }
      switch (cue.latePolicy) {
        case 'fire_within_grace':
          pushSkip(cue.id, 'late_beyond_grace')
          updatedCues.push(cue)
          break
        case 'skip': {
          pushSkip(cue.id, 'late_skip')
          // Remain armed so a later seek into the window could still apply;
          // seekPolicy suppress_refire only matters after fire.
          updatedCues.push(cue)
          break
        }
        case 'cancel': {
          pushSkip(cue.id, 'late_cancel')
          updatedCues.push({ ...cue, armState: 'cancelled' })
          break
        }
        default:
          pushSkip(cue.id, 'late_beyond_grace')
          updatedCues.push(cue)
      }
      continue
    }

    // Due within grace — fire once (seekPolicy suppress_refire via armState 'fired').
    const fired: CueSequenceCue = { ...cue, armState: 'fired' }
    fires.push(fired)
    updatedCues.push(fired)
  }

  return { fires, skips, suspend, updatedCues }
}

/** Resolve the due service time for a cue trigger, or null if unknown. */
export function cueDueServiceUs(cue: CueSequenceCue): ServiceTimeUs | null {
  return triggerDueUs(cue)
}
