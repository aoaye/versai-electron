/**
 * VRS-274 — Frozen Epic 44 archive capability record (in-repo defaults).
 * Mirrors scripts/archive-retrieval-benchmark/epic44-policy.v1.json —
 * hosts read this record to know what archive capabilities are shippable and
 * what safe defaults to apply when a capability is BLOCKED.
 */

import type {
  Epic44CapabilityId,
  Epic44GateDecision,
  Epic44PackagedOsId,
  Epic44SafeDefault
} from './types'

export const EPIC44_ARCHIVE_GATES_POLICY_REF =
  'scripts/archive-retrieval-benchmark/epic44-policy.v1.json' as const
export const EPIC44_ARCHIVE_GATES_THRESHOLDS_REF =
  'scripts/archive-retrieval-benchmark/epic44-thresholds.v1.json' as const
export const EPIC44_ARCHIVE_GATES_PLATFORMS_DIR =
  'scripts/archive-retrieval-benchmark/epic44-platforms' as const
export const EPIC44_ARCHIVE_GATES_EVIDENCE_DESIGNATION = 'synthetic-regression-only' as const
export const EPIC44_ARCHIVE_GATES_POLICY_VERSION = 'v1' as const

export interface Epic44CapabilityRecordEntry {
  decision: Epic44GateDecision
  safeDefault: Epic44SafeDefault
  rationale: string
}

export interface Epic44ProceduralRecordEntry {
  decision: Epic44GateDecision
  operatorRecordable: boolean
  rationale: string
}

export const EPIC44_ARCHIVE_CAPABILITY_RECORD = {
  version: 1 as const,
  epic: 'epic-44' as const,
  policyVersion: EPIC44_ARCHIVE_GATES_POLICY_VERSION,
  sourceTicket: 'VRS-274',
  evidenceDesignation: EPIC44_ARCHIVE_GATES_EVIDENCE_DESIGNATION,
  policyRef: EPIC44_ARCHIVE_GATES_POLICY_REF,
  thresholdsRef: EPIC44_ARCHIVE_GATES_THRESHOLDS_REF,
  platformsDir: EPIC44_ARCHIVE_GATES_PLATFORMS_DIR,
  requirePackagedRecordForPromotion: true as const,
  forbidFabricatedPackagedPass: true as const,
  capabilities: {
    ingest: {
      decision: 'PASS',
      safeDefault: 'enabled',
      rationale:
        'VRS-269 ingest host activates atomic index generations; content-hash idempotent, live-yield safe.'
    },
    retrieval: {
      decision: 'PASS',
      safeDefault: 'lexical_fallback',
      rationale:
        'VRS-268 selected profile: FTS + bounded exact matrix PASS synthetic small/medium; renderer/live falls back to lexical.'
    },
    search: {
      decision: 'PASS',
      safeDefault: 'lexical_fallback',
      rationale:
        'VRS-270 hybrid RRF fusion returns exact/structured/lexical hits; semantic arm optional and cascades to lexical when unavailable.'
    },
    workspace: {
      decision: 'PASS',
      safeDefault: 'enabled',
      rationale:
        'VRS-271 Archive workspace surfaces catalogue + search + evidence; renderer never opens Electron windows.'
    },
    collections: {
      decision: 'PASS',
      safeDefault: 'reference_only',
      rationale:
        'VRS-272 saved queries / collections / exports; reference-only exports never embed private text; mayExport gates self-contained.'
    },
    maintenance: {
      decision: 'PASS',
      safeDefault: 'enabled',
      rationale:
        'VRS-273 maintenance host: audit + resumable rebuild + compact; prior generation stays active under fault/upgrade.'
    },
    liveConcurrency: {
      decision: 'PASS',
      safeDefault: 'enabled',
      rationale:
        'VRS-269/273 yield archive work under asrBusy / presentationBusy; search still returns within generous latency budget.'
    },
    review: {
      decision: 'PASS',
      safeDefault: 'enabled',
      rationale:
        'Canonical Service Review path stays usable under fail-closed policy when archive capabilities are BLOCKED.'
    }
  } satisfies Record<Epic44CapabilityId, Epic44CapabilityRecordEntry>,
  packaged: {
    windows: {
      decision: 'DEFER',
      operatorRecordable: true,
      rationale:
        'Packaged Windows archive-workspace checklist not executed. Promotion requires epic44-platforms/local/windows.record.v1.json (operator-recorded).'
    },
    macos: {
      decision: 'DEFER',
      operatorRecordable: true,
      rationale:
        'Packaged macOS archive-workspace checklist not executed. Promotion requires epic44-platforms/local/macos.record.v1.json (operator-recorded).'
    },
    linux: {
      decision: 'DEFER',
      operatorRecordable: true,
      rationale:
        'Packaged Linux archive-workspace checklist not executed. Promotion requires epic44-platforms/local/linux.record.v1.json (operator-recorded).'
    }
  } satisfies Record<Epic44PackagedOsId, Epic44ProceduralRecordEntry>,
  proceduralGates: {
    largeArchiveSoak: {
      decision: 'DEFER',
      operatorRecordable: true,
      rationale:
        'Large synthetic / consented archive soak is not a CI gate. Use --include-large locally; do not invent numbers.'
    },
    annPackagingSoak: {
      decision: 'DEFER',
      operatorRecordable: false,
      rationale: 'No ANN dependency selected; packaging soak remains DEFER (VRS-268 stub).'
    },
    sqliteVecPackaging: {
      decision: 'BLOCKED',
      operatorRecordable: false,
      rationale:
        'sqlite-vec not present; do not add native vector extensions without an independent packaging ticket.'
    },
    graphPrivacyGate: {
      decision: 'DEFER',
      operatorRecordable: false,
      rationale:
        'Graph inputs owned by VRS-283. Epic 44 records graphInputsPresent=false and defers graph privacy assertion.'
    }
  } satisfies Record<string, Epic44ProceduralRecordEntry>
} as const

export type Epic44ArchiveCapabilityRecord = typeof EPIC44_ARCHIVE_CAPABILITY_RECORD

export function epic44CapabilityDecision(capability: Epic44CapabilityId): Epic44GateDecision {
  return EPIC44_ARCHIVE_CAPABILITY_RECORD.capabilities[capability].decision
}

export function epic44PackagedDecision(os: Epic44PackagedOsId): Epic44GateDecision {
  return EPIC44_ARCHIVE_CAPABILITY_RECORD.packaged[os].decision
}
