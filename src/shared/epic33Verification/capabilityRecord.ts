/**
 * VRS-326 — Frozen Epic 33 professional-outputs capability record (in-repo defaults).
 * Mirrors scripts/epic33-verification/epic33-policy.v1.json —
 * hosts read this record to know what Epic 33 capabilities are shippable under
 * synthetic evidence and what remains procedural DEFER.
 */

import type {
  Epic33CapabilityId,
  Epic33GateDecision,
  Epic33PackagedOsId,
  Epic33SafeDefault
} from './types'

export const EPIC33_GATES_POLICY_REF = 'scripts/epic33-verification/epic33-policy.v1.json' as const
export const EPIC33_GATES_THRESHOLDS_REF =
  'scripts/epic33-verification/epic33-thresholds.v1.json' as const
export const EPIC33_GATES_PLATFORMS_DIR = 'scripts/epic33-verification/epic33-platforms' as const
export const EPIC33_GATES_EVIDENCE_DESIGNATION = 'synthetic-regression-only' as const
export const EPIC33_GATES_POLICY_VERSION = 'v1' as const

export interface Epic33CapabilityRecordEntry {
  decision: Epic33GateDecision
  safeDefault: Epic33SafeDefault
  rationale: string
}

export interface Epic33ProceduralRecordEntry {
  decision: Epic33GateDecision
  operatorRecordable: boolean
  rationale: string
}

export const EPIC33_CAPABILITY_RECORD = {
  version: 1 as const,
  epic: 'epic-33' as const,
  policyVersion: EPIC33_GATES_POLICY_VERSION,
  sourceTicket: 'VRS-326',
  evidenceDesignation: EPIC33_GATES_EVIDENCE_DESIGNATION,
  policyRef: EPIC33_GATES_POLICY_REF,
  thresholdsRef: EPIC33_GATES_THRESHOLDS_REF,
  platformsDir: EPIC33_GATES_PLATFORMS_DIR,
  requirePackagedRecordForPromotion: true as const,
  forbidFabricatedPackagedPass: true as const,
  requireSixHourRecordForPromotion: true as const,
  capabilities: {
    corePresentation: {
      decision: 'PASS',
      safeDefault: 'enabled',
      rationale:
        'Core Audience presentation remains usable under fail-closed policy when optional Epic 33 subsystems are BLOCKED.'
    },
    stage: {
      decision: 'PASS',
      safeDefault: 'optional',
      rationale:
        'VRS-177 multi-route Stage synthetic builder budget and Audience isolation hold under unit concurrent stubs.'
    },
    ndi: {
      decision: 'PASS',
      safeDefault: 'optional',
      rationale:
        'VRS-178/179 NDI synthetic concurrent budgets; honest unavailable is not fabricated PASS.'
    },
    audio: {
      decision: 'PASS',
      safeDefault: 'optional',
      rationale:
        'VRS-181 multichannel routing: device-loss silence and click isolation hold under synthetic fault stubs.'
    },
    recording: {
      decision: 'PASS',
      safeDefault: 'optional',
      rationale:
        'Recording policy/storage synthetic soak; secrets never appear in verification reports.'
    },
    timecode: {
      decision: 'PASS',
      safeDefault: 'optional',
      rationale:
        'VRS-174 service-clock mapping remains consistent through virtual long advances and discontinuities.'
    },
    concurrentSubsystems: {
      decision: 'PASS',
      safeDefault: 'enabled',
      rationale:
        'Synthetic concurrent Stage/NDI/audio/recording/timecode stubs stay within Epic 33 budgets without blocking Audience.'
    },
    faultRecovery: {
      decision: 'PASS',
      safeDefault: 'enabled',
      rationale:
        'Staged fault stubs recover or fail closed on optional paths while core Audience remains usable.'
    }
  } satisfies Record<Epic33CapabilityId, Epic33CapabilityRecordEntry>,
  packaged: {
    windows: {
      decision: 'DEFER',
      operatorRecordable: true,
      rationale:
        'Packaged Windows professional-outputs checklist not executed. Promotion requires epic33-platforms/local/windows.record.v1.json (operator-recorded).'
    },
    macos: {
      decision: 'DEFER',
      operatorRecordable: true,
      rationale:
        'Packaged macOS professional-outputs checklist not executed. Promotion requires epic33-platforms/local/macos.record.v1.json (operator-recorded).'
    },
    linux: {
      decision: 'DEFER',
      operatorRecordable: true,
      rationale:
        'Packaged Linux professional-outputs checklist not executed. Promotion requires epic33-platforms/local/linux.record.v1.json (operator-recorded).'
    }
  } satisfies Record<Epic33PackagedOsId, Epic33ProceduralRecordEntry>,
  proceduralGates: {
    sustainedSixHour: {
      decision: 'DEFER',
      operatorRecordable: true,
      rationale:
        'Sustained six-hour wall / packaged marathon is not a CI gate. Virtual ≥6h advances cover synthetic regression; promotion requires operator six-hour record.'
    }
  } satisfies Record<string, Epic33ProceduralRecordEntry>
} as const

export type Epic33CapabilityRecord = typeof EPIC33_CAPABILITY_RECORD

export function epic33CapabilityDecision(capability: Epic33CapabilityId): Epic33GateDecision {
  return EPIC33_CAPABILITY_RECORD.capabilities[capability].decision
}

export function epic33PackagedDecision(os: Epic33PackagedOsId): Epic33GateDecision {
  return EPIC33_CAPABILITY_RECORD.packaged[os].decision
}
