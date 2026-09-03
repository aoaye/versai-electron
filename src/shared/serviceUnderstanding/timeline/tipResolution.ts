import type { ServicePhaseChangedPayload } from '../../serviceEvents'
import type { ServicePhaseLabel } from '../replay/types'
import type { ServiceTimelinePolicy } from './policy'
import { mergeServiceTimelinePolicy } from './policy'
import type { TimelineSourceEvent } from './types'

/** Tip-resolved SERVICE_PHASE_CHANGED event ready for intervalization. */
export interface ResolvedPhaseTip {
  id: string
  sequence: number
  startServiceUs: number
  phase: ServicePhaseLabel
  confidence: number
  evidenceIds: string[]
  analysisRunId: string | null
  recognizerVersion: string
  configVersion: string
  supersedesEventId: string | null
}

function isPhaseChangedPayload(payload: unknown): payload is ServicePhaseChangedPayload {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    'phase' in payload &&
    typeof (payload as ServicePhaseChangedPayload).phase === 'string' &&
    typeof (payload as ServicePhaseChangedPayload).confidence === 'number'
  )
}

/**
 * Resolve the authoritative SERVICE_PHASE_CHANGED tip chain via supersedesEventId.
 *
 * Matches transcript tip-map spirit: later supersessions win; walk back from the
 * primary tip to recover chronological phase transitions. Superseded mid-chain
 * corrections are excluded when a newer event supersedes them.
 */
export function resolveServicePhaseTipSequence(
  events: readonly TimelineSourceEvent[],
  policy?: Partial<ServiceTimelinePolicy>
): ResolvedPhaseTip[] {
  const merged = mergeServiceTimelinePolicy(policy)
  const phaseEvents = events.filter((event) => event.eventType === 'SERVICE_PHASE_CHANGED')
  if (phaseEvents.length === 0) return []

  const bySequence = [...phaseEvents].sort((a, b) => a.sequence - b.sequence)
  const byId = new Map(bySequence.map((event) => [event.id, event]))

  /** supersededId → newer event id (later sequence wins). */
  const tipBySuperseded = new Map<string, string>()
  for (const event of bySequence) {
    if (event.supersedesEventId) {
      tipBySuperseded.set(event.supersedesEventId, event.id)
    }
  }

  const tips = bySequence.filter((event) => !tipBySuperseded.has(event.id))
  if (tips.length === 0) return []

  // Primary tip = highest sequence (covers tip-of-chain corrections).
  tips.sort((a, b) => b.sequence - a.sequence)
  const primaryTip = tips[0]!

  const chain: TimelineSourceEvent[] = []
  let current: TimelineSourceEvent | undefined = primaryTip
  const seen = new Set<string>()
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    chain.push(current)
    const predId = current.supersedesEventId
    if (!predId) break
    // Prefer tip-resolved predecessor when a correction replaced the linked node.
    let pred = byId.get(predId)
    const redirect = tipBySuperseded.get(predId)
    if (redirect && redirect !== current.id) {
      const redirected = byId.get(redirect)
      if (redirected && !seen.has(redirected.id)) {
        pred = redirected
      }
    }
    current = pred
  }

  const chronological = chain.reverse()

  const compareTips = (a: ResolvedPhaseTip, b: ResolvedPhaseTip): number => {
    if (a.startServiceUs !== b.startServiceUs) {
      return a.startServiceUs - b.startServiceUs
    }
    if (merged.tipOrder === 'startUs_then_sequence') {
      return a.sequence - b.sequence
    }
    return a.sequence - b.sequence
  }

  const resolved: ResolvedPhaseTip[] = []
  for (const event of chronological) {
    if (!isPhaseChangedPayload(event.payload)) continue
    resolved.push({
      id: event.id,
      sequence: event.sequence,
      startServiceUs: event.startServiceUs,
      phase: event.payload.phase,
      confidence: event.payload.confidence,
      evidenceIds: [...event.payload.evidenceIds],
      analysisRunId: event.payload.analysisRunId,
      recognizerVersion: event.payload.recognizerVersion,
      configVersion: event.payload.configVersion,
      supersedesEventId: event.supersedesEventId
    })
  }

  return resolved.sort(compareTips)
}

/**
 * Walk tipBySuperseded forward from an event id (test / diagnostics helper).
 */
export function resolvePhaseEventTip(
  eventId: string,
  tipBySuperseded: ReadonlyMap<string, string>
): string {
  let current = eventId
  const seen = new Set<string>()
  while (tipBySuperseded.has(current) && !seen.has(current)) {
    seen.add(current)
    current = tipBySuperseded.get(current)!
  }
  return current
}

export function buildPhaseTipBySuperseded(
  events: readonly TimelineSourceEvent[]
): Map<string, string> {
  const tipBySuperseded = new Map<string, string>()
  const phaseEvents = [...events]
    .filter((event) => event.eventType === 'SERVICE_PHASE_CHANGED')
    .sort((a, b) => a.sequence - b.sequence)
  for (const event of phaseEvents) {
    if (event.supersedesEventId) {
      tipBySuperseded.set(event.supersedesEventId, event.id)
    }
  }
  return tipBySuperseded
}
