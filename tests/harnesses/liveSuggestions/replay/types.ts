import type { StabilizedTranscriptSnapshot } from '../../../../src/shared/transcriptStabilization'
import type { RetrievalCandidate } from '../../../../src/shared/retrieval/fusion'
import type { SemanticOutcome } from '../../../../src/shared/retrieval/semanticReadiness'
import type { SuggestionCardModel } from '../../../../src/shared/liveSuggestions/types'

export const LIVE_SCRIPTURE_E2E_FIXTURE_VERSION = 1 as const
export const LIVE_SCRIPTURE_E2E_TRACE_SCHEMA = 'live-scripture-e2e-trace.v1' as const
export const LIVE_SCRIPTURE_E2E_METRICS_VERSION = 1 as const

export const LIVE_SCRIPTURE_SCENARIO_CLASSES = [
  'explicit_ref',
  'paraphrase',
  'noisy',
  'revised',
  'long_session',
  'wrong_book',
  'semantic_unavailable',
  'semantic_late',
  'manual_override'
] as const

export type LiveScriptureScenarioClass = (typeof LIVE_SCRIPTURE_SCENARIO_CLASSES)[number]

export type LiveScriptureSplit = 'development' | 'held-out'

export interface LiveScriptureProvenance {
  source: 'synthetic' | 'consented-local' | 'redacted'
  description: string
  createdAt: string
  licence?: string
}

export interface UsefulWindow {
  startMs: number
  endMs: number
  acceptableCanonicalVerseIds: string[]
}

export interface LiveScriptureExpected {
  usefulWindows: UsefulWindow[]
  /** Factual presentation outcome. Live must remain null under Suggestions Only. */
  factualOutcome: {
    previewRefId: string | null
    liveRefId: null
  }
}

export interface ScriptedRetrievalResponse {
  candidates: RetrievalCandidate[]
  semanticOutcome: SemanticOutcome
  latencyMs?: number
}

export type LiveScriptureReplayEvent =
  | {
      tMs: number
      kind: 'snapshot'
      snapshot: StabilizedTranscriptSnapshot
    }
  | {
      tMs: number
      kind: 'operator'
      type: 'accept' | 'dismiss' | 'ignore' | 'freeze' | 'unfreeze'
      refId?: string
    }

export interface LiveScriptureFixtureCase {
  id: string
  description: string
  scenarioClass: LiveScriptureScenarioClass
  split: LiveScriptureSplit
  entryMode: 'snapshots'
  events: LiveScriptureReplayEvent[]
  expected: LiveScriptureExpected
  /** Deterministic retrieval responses keyed by exact query text. */
  retrievalByQuery: Record<string, ScriptedRetrievalResponse>
}

export interface LiveScriptureFixtureBundle {
  version: typeof LIVE_SCRIPTURE_E2E_FIXTURE_VERSION
  provenance: LiveScriptureProvenance
  cases: LiveScriptureFixtureCase[]
}

export interface StageLatencyMs {
  assemblerMs: number
  retrievalMs: number
  trackerMs: number
  endToEndMs: number | null
}

export interface LiveScriptureSearchTrace {
  tMs: number
  triggerId: string
  queryText: string
  candidateCount: number
  semanticOutcome: SemanticOutcome
  cards: SuggestionCardModel[]
  stageLatencyMs: StageLatencyMs
}

export interface LiveScriptureOperatorTrace {
  tMs: number
  type: 'accept' | 'dismiss' | 'ignore' | 'freeze' | 'unfreeze'
  refId: string | null
  /** Always false — harness never mutates Preview/Live presentation. */
  mutatedLive: false
  mutatedPreview: false
}

export interface LiveScriptureCaseReport {
  caseId: string
  scenarioClass: LiveScriptureScenarioClass
  split: LiveScriptureSplit
  searches: LiveScriptureSearchTrace[]
  operators: LiveScriptureOperatorTrace[]
  visibleCardIdsAtEnd: string[]
  timeToUsefulMs: number | null
  usefulHit: boolean
  abstained: boolean
  churnEvents: number
  diagnosableFailure: string | null
  factualOutcome: LiveScriptureExpected['factualOutcome']
  traceSchema: typeof LIVE_SCRIPTURE_E2E_TRACE_SCHEMA
}

export interface LiveScriptureHarnessReport {
  metricsVersion: typeof LIVE_SCRIPTURE_E2E_METRICS_VERSION
  generatedAt: string
  provenance: LiveScriptureProvenance
  cases: LiveScriptureCaseReport[]
  summary: {
    caseCount: number
    developmentCount: number
    heldOutCount: number
    usefulHitRate: number
    abstentionRate: number
    medianTimeToUsefulMs: number | null
  }
  automation: {
    allowAutoSelect: false
    allowAutoDisplayScripture: false
  }
  thresholdAuthority: 'vrs-216'
}
