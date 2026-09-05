/**
 * Cue dry-run simulation (VRS-237) — evaluateCueTick + recording executor, no live fire.
 */

import { evaluateCueTick } from '../timecodeCues/evaluateCueTick'
import type { CueSequence } from '../timecodeCues/types'
import type { ServiceTimeUs } from '../serviceClockMapping'
import type { AutomationDryRunCueTickResult } from './types'

export function drySimulateCueTick(input: {
  sequence: CueSequence
  serviceUs: ServiceTimeUs
  nowMs?: number
  suspended?: boolean
  mappedUncertaintyByObservationId?: Readonly<Record<string, ServiceTimeUs | null | undefined>>
}): AutomationDryRunCueTickResult {
  const nowMs = input.nowMs ?? Date.now()
  const tick = evaluateCueTick({
    sequence: input.sequence,
    serviceUs: input.serviceUs,
    nowMs,
    suspended: input.suspended === true,
    mappedUncertaintyByObservationId: input.mappedUncertaintyByObservationId
  })

  const wouldExecute = tick.fires.map((cue) => ({
    commandId: String(cue.commandId),
    cueId: cue.id,
    idempotencyKey: cue.idempotencyKey,
    correlationId: `dry_run:cue:${cue.id}`
  }))

  return {
    mode: 'dry_run',
    sequenceId: input.sequence.sequenceId,
    serviceUs: input.serviceUs,
    fires: tick.fires.map((c) => ({
      cueId: c.id,
      commandId: String(c.commandId),
      idempotencyKey: c.idempotencyKey
    })),
    skips: tick.skips.map((s) => ({ cueId: s.cueId, reason: s.reason })),
    suspend: tick.suspend,
    wouldExecute
  }
}
