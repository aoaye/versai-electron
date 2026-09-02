/**
 * Optional musical section evidence for instrumental passages (VRS-170).
 * Providers never issue Preview/Live commands — evidence only.
 */

export const MUSICAL_SECTION_EVIDENCE_VERSION = 1 as const

export const MUSICAL_SECTION_MAX_EVIDENCE_PER_POLL = 8
export const MUSICAL_SECTION_MAX_INTERVAL_MS = 60_000

export type MusicalSectionKind = 'continuity' | 'section_change'

export interface MusicalSectionAudioInterval {
  startMs: number
  endMs: number
}

export interface MusicalSectionEvidence {
  tMs: number
  kind: MusicalSectionKind
  /** Structural hint only — never a slide/line command. */
  occurrenceId?: string
  confidence: number
  latencyMs: number
  featureVersion: string
  policyVersion: typeof MUSICAL_SECTION_EVIDENCE_VERSION
  audioInterval: MusicalSectionAudioInterval
  source: 'noop' | 'vad' | string
}

export interface MusicalSectionEvidenceProvider {
  /** Hard-bounded; must not throw into the live path. */
  poll(tMs: number): MusicalSectionEvidence[]
  reset(): void
  /** Capability / packaging gate — false for the VRS-170 REJECT ship. */
  isEnabled(): boolean
}

/**
 * Conservative measured REJECT (VRS-319): frozen provider gates unmet because VRS-318 left
 * held-out/packaged worship audio empty. Not a finding that all external runtimes are unsuitable.
 */
export type MusicalSectionStrategyDecision = 'reject' | 'select'

export const MUSICAL_SECTION_STRATEGY: {
  version: 2
  decision: MusicalSectionStrategyDecision
  retainedPath: 'vad_only'
  sourceTicket: 'VRS-319'
  evidenceDesignation: 'corpus-unavailable-reject'
  gatesRef: 'scripts/musical-section-benchmark/provider-gates.v1.json'
  approvedProviders: readonly string[]
  rationale: string
} = {
  version: 2,
  decision: 'reject',
  retainedPath: 'vad_only',
  sourceTicket: 'VRS-319',
  evidenceDesignation: 'corpus-unavailable-reject',
  gatesRef: 'scripts/musical-section-benchmark/provider-gates.v1.json',
  approvedProviders: [],
  rationale:
    'VRS-319 froze provider-gates.v1.json with heldOut.minCaseCount=0 and empty packagedProfiles (VRS-318 corpus unavailable). No MIR provider may SELECT; retain VAD silence_start/silence_end INSTRUMENTAL / no-op path until held-out packaged evidence exists.'
}

export function isMusicalSectionStrategySelected(): boolean {
  return MUSICAL_SECTION_STRATEGY.decision === 'select'
}

/** No-op provider used when musical section inference is disabled/rejected. */
export const noopMusicalSectionEvidenceProvider: MusicalSectionEvidenceProvider = {
  poll(): MusicalSectionEvidence[] {
    return []
  },
  reset(): void {
    // intentionally empty — no session state
  },
  isEnabled(): boolean {
    return false
  }
}

function clampInterval(interval: MusicalSectionAudioInterval): MusicalSectionAudioInterval | null {
  if (!Number.isFinite(interval.startMs) || !Number.isFinite(interval.endMs)) return null
  if (interval.endMs < interval.startMs) return null
  if (interval.endMs - interval.startMs > MUSICAL_SECTION_MAX_INTERVAL_MS) return null
  return interval
}

/**
 * Bound and sanitize provider output. Never throws; overflow truncates.
 */
export function sanitizeMusicalSectionEvidence(
  rows: MusicalSectionEvidence[] | null | undefined
): MusicalSectionEvidence[] {
  if (!rows || rows.length === 0) return []
  const out: MusicalSectionEvidence[] = []
  for (const row of rows) {
    if (out.length >= MUSICAL_SECTION_MAX_EVIDENCE_PER_POLL) break
    if (!row || typeof row.tMs !== 'number' || !Number.isFinite(row.tMs)) continue
    if (row.kind !== 'continuity' && row.kind !== 'section_change') continue
    const interval = clampInterval(row.audioInterval)
    if (!interval) continue
    const confidence = Math.max(0, Math.min(1, Number(row.confidence) || 0))
    out.push({
      ...row,
      confidence,
      latencyMs: Math.max(0, Number(row.latencyMs) || 0),
      policyVersion: MUSICAL_SECTION_EVIDENCE_VERSION,
      audioInterval: interval
    })
  }
  return out
}

/**
 * Wraps a provider so poll/reset never throw into tracking.
 */
export function createSafeMusicalSectionEvidenceProvider(
  inner: MusicalSectionEvidenceProvider = noopMusicalSectionEvidenceProvider
): MusicalSectionEvidenceProvider {
  return {
    isEnabled(): boolean {
      try {
        return inner.isEnabled() === true
      } catch {
        return false
      }
    },
    reset(): void {
      try {
        inner.reset()
      } catch {
        // ignore
      }
    },
    poll(tMs: number): MusicalSectionEvidence[] {
      try {
        if (!this.isEnabled()) return []
        return sanitizeMusicalSectionEvidence(inner.poll(tMs))
      } catch {
        return []
      }
    }
  }
}
