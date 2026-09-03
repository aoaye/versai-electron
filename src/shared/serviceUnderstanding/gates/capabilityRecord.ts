/**
 * Frozen VRS-227 Service Understanding capability record (in-repo defaults).
 * Mirrors scripts/service-understanding-benchmark/capability-policy.v1.json —
 * hosts must keep liveProvisionalEnabled=false until an independent live gate PASSes.
 */

import type {
  ServiceUnderstandingCapabilityId,
  ServiceUnderstandingGateDecision,
  ServiceUnderstandingSafeDefault
} from './types'

export const SERVICE_UNDERSTANDING_GATES_POLICY_REF =
  'scripts/service-understanding-benchmark/capability-policy.v1.json' as const
export const SERVICE_UNDERSTANDING_GATES_THRESHOLDS_REF =
  'scripts/service-understanding-benchmark/thresholds.v1.json' as const
export const SERVICE_UNDERSTANDING_GATES_EVIDENCE_DESIGNATION = 'synthetic-regression-only' as const
export const SERVICE_UNDERSTANDING_GATES_POLICY_VERSION = 'v1' as const

export interface ServiceUnderstandingCapabilityRecordEntry {
  decision: ServiceUnderstandingGateDecision
  safeDefault: ServiceUnderstandingSafeDefault
  rationale: string
}

export const SERVICE_UNDERSTANDING_CAPABILITY_RECORD = {
  version: 1 as const,
  policyVersion: SERVICE_UNDERSTANDING_GATES_POLICY_VERSION,
  sourceTicket: 'VRS-227',
  evidenceDesignation: SERVICE_UNDERSTANDING_GATES_EVIDENCE_DESIGNATION,
  policyRef: SERVICE_UNDERSTANDING_GATES_POLICY_REF,
  thresholdsRef: SERVICE_UNDERSTANDING_GATES_THRESHOLDS_REF,
  approvedLiveProvisional: false as const,
  forceLiveProvisionalBlocked: true as const,
  capabilities: {
    phase: {
      decision: 'PASS',
      safeDefault: 'advisory_enabled',
      rationale:
        'Synthetic phase F1 floors met on VRS-219 corpus (heuristic-baseline-v1). Field calibration DEFER.'
    },
    timeline: {
      decision: 'DEFER',
      safeDefault: 'advisory_enabled',
      rationale: 'No harness aggregate for timeline accuracy; advisory path unit-tested (VRS-221).'
    },
    planAlignment: {
      decision: 'DEFER',
      safeDefault: 'advisory_enabled',
      rationale:
        'No harness aggregate for plan-alignment correction rates; advisory path unit-tested (VRS-222).'
    },
    topics: {
      decision: 'BLOCKED',
      safeDefault: 'advisory_enabled_unvalidated',
      rationale:
        'Synthetic topic boundary F1 / label accuracy below thresholds; do not claim quality-gated topic ship.'
    },
    facts: {
      decision: 'PASS',
      safeDefault: 'advisory_enabled',
      rationale: 'Synthetic extraction precision/recall floors met on VRS-219 corpus.'
    },
    notes: {
      decision: 'PASS',
      safeDefault: 'advisory_enabled',
      rationale:
        'Synthetic note-evidence regression floors met; validateNoteDocument still rejects missing citations.'
    },
    liveProvisional: {
      decision: 'BLOCKED',
      safeDefault: 'disabled',
      rationale:
        'Independent live resource gate has not PASSed. Hosts keep liveProvisionalEnabled=false as const.'
    },
    review: {
      decision: 'PASS',
      safeDefault: 'enabled',
      rationale:
        'Factual transcript/event Review remains usable under fail-closed policy when interpreted/synthesized capabilities are BLOCKED.'
    }
  } satisfies Record<ServiceUnderstandingCapabilityId, ServiceUnderstandingCapabilityRecordEntry>
} as const

export type ServiceUnderstandingCapabilityRecord = typeof SERVICE_UNDERSTANDING_CAPABILITY_RECORD

export function serviceUnderstandingCapabilityDecision(
  capability: ServiceUnderstandingCapabilityId
): ServiceUnderstandingGateDecision {
  return SERVICE_UNDERSTANDING_CAPABILITY_RECORD.capabilities[capability].decision
}

export function isLiveProvisionalCapabilityBlocked(): boolean {
  return (
    SERVICE_UNDERSTANDING_CAPABILITY_RECORD.forceLiveProvisionalBlocked &&
    SERVICE_UNDERSTANDING_CAPABILITY_RECORD.capabilities.liveProvisional.decision === 'BLOCKED' &&
    SERVICE_UNDERSTANDING_CAPABILITY_RECORD.approvedLiveProvisional === false
  )
}
