import { replayLiveScriptureCase } from './pipeline'
import type {
  LiveScriptureFixtureBundle,
  LiveScriptureHarnessReport,
  LiveScriptureProvenance
} from './types'
import { LIVE_SCRIPTURE_E2E_METRICS_VERSION } from './types'

function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
    : (sorted[mid] ?? null)
}

export function runLiveScriptureHarness(
  bundle: LiveScriptureFixtureBundle,
  options?: { generatedAt?: string }
): LiveScriptureHarnessReport {
  const cases = bundle.cases.map((fixtureCase) => replayLiveScriptureCase(fixtureCase))
  const developmentCount = cases.filter((row) => row.split === 'development').length
  const heldOutCount = cases.filter((row) => row.split === 'held-out').length
  const usefulHits = cases.filter((row) => row.usefulHit).length
  const abstentions = cases.filter((row) => row.abstained).length
  const timeToUseful = cases
    .map((row) => row.timeToUsefulMs)
    .filter((value): value is number => value != null)

  return {
    metricsVersion: LIVE_SCRIPTURE_E2E_METRICS_VERSION,
    generatedAt: options?.generatedAt ?? new Date().toISOString(),
    provenance: bundle.provenance,
    cases,
    summary: {
      caseCount: cases.length,
      developmentCount,
      heldOutCount,
      usefulHitRate: cases.length === 0 ? 0 : usefulHits / cases.length,
      abstentionRate: cases.length === 0 ? 0 : abstentions / cases.length,
      medianTimeToUsefulMs: median(timeToUseful)
    },
    automation: {
      allowAutoSelect: false,
      allowAutoDisplayScripture: false
    },
    thresholdAuthority: 'vrs-216'
  }
}

export function stableStringify(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`
}

export type { LiveScriptureProvenance }
