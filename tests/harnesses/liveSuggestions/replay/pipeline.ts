import type { StabilizedTranscriptSnapshot } from '../../../../src/shared/transcriptStabilization'
import { UtteranceAssembler } from '../../../../src/shared/liveSuggestions/utteranceAssembler'
import { SuggestionTracker } from '../../../../src/shared/liveSuggestions/suggestionTracker'
import type { SuggestionCardModel } from '../../../../src/shared/liveSuggestions/types'
import type {
  LiveScriptureCaseReport,
  LiveScriptureFixtureCase,
  LiveScriptureOperatorTrace,
  LiveScriptureSearchTrace,
  ScriptedRetrievalResponse
} from './types'
import { LIVE_SCRIPTURE_E2E_TRACE_SCHEMA } from './types'

class VirtualClock {
  private now = 0
  set(ms: number): void {
    this.now = ms
  }
  nowMs(): number {
    return this.now
  }
}

function emptyResponse(): ScriptedRetrievalResponse {
  return {
    candidates: [],
    semanticOutcome: 'unavailable',
    latencyMs: 0
  }
}

function usefulHitAt(
  cards: readonly SuggestionCardModel[],
  fixtureCase: LiveScriptureFixtureCase,
  tMs: number
): boolean {
  const visible = cards.filter((card) => card.visible)
  if (visible.length === 0) return false
  for (const window of fixtureCase.expected.usefulWindows) {
    if (tMs < window.startMs || tMs > window.endMs) continue
    if (
      visible.some((card) => window.acceptableCanonicalVerseIds.includes(card.canonicalVerseId))
    ) {
      return true
    }
  }
  return false
}

/**
 * Deterministic virtual-clock replay of production assembler + tracker with scripted retrieval.
 * Never mutates Preview/Live presentation state.
 */
export function replayLiveScriptureCase(
  fixtureCase: LiveScriptureFixtureCase
): LiveScriptureCaseReport {
  const clock = new VirtualClock()
  const assembler = new UtteranceAssembler({
    clock,
    createId: () => `trigger-${fixtureCase.id}-${clock.nowMs()}`,
    config: {
      // Benchmark fixtures use short committed phrases; keep thresholds low and deterministic.
      throttleMs: 0,
      minMeaningfulChars: 4,
      maxIntervalMs: 60_000
    }
  })
  const tracker = new SuggestionTracker({}, clock)

  const searches: LiveScriptureSearchTrace[] = []
  const operators: LiveScriptureOperatorTrace[] = []
  let firstUsefulMs: number | null = null
  let churnEvents = 0
  let previousVisible = new Set<string>()
  let diagnosableFailure: string | null = null
  let lastCards: SuggestionCardModel[] = []

  const timeline = [...fixtureCase.events].sort((a, b) => a.tMs - b.tMs)

  for (const event of timeline) {
    clock.set(event.tMs)

    if (event.kind === 'operator') {
      operators.push({
        tMs: event.tMs,
        type: event.type,
        refId: event.refId ?? null,
        mutatedLive: false,
        mutatedPreview: false
      })
      continue
    }

    const snapshot: StabilizedTranscriptSnapshot = event.snapshot
    const assembleStarted = performance.now()
    const trigger = assembler.ingest(snapshot)
    const assemblerMs = performance.now() - assembleStarted
    if (!trigger) continue

    const scripted = fixtureCase.retrievalByQuery[trigger.queryText] ?? emptyResponse()
    const retrievalMs = scripted.latencyMs ?? 0
    if (scripted.semanticOutcome === 'unavailable' || scripted.semanticOutcome === 'failed') {
      diagnosableFailure = `semantic_${scripted.semanticOutcome}`
    } else if (scripted.semanticOutcome === 'timed_out') {
      diagnosableFailure = 'semantic_timed_out'
    }

    const trackStarted = performance.now()
    const cards = tracker.ingest({
      candidates: scripted.candidates,
      referenceLabels: Object.fromEntries(
        scripted.candidates.map((candidate) => [
          candidate.canonicalVerseId,
          candidate.canonicalVerseId
        ])
      ),
      snippets: Object.fromEntries(
        scripted.candidates.map((candidate) => [
          candidate.canonicalVerseId,
          candidate.canonicalVerseId
        ])
      )
    })
    const trackerMs = performance.now() - trackStarted
    lastCards = cards

    const visibleIds = new Set(cards.filter((card) => card.visible).map((c) => c.canonicalVerseId))
    for (const id of visibleIds) {
      if (!previousVisible.has(id)) churnEvents += 1
    }
    for (const id of previousVisible) {
      if (!visibleIds.has(id)) churnEvents += 1
    }
    previousVisible = visibleIds

    const useful = usefulHitAt(cards, fixtureCase, event.tMs)
    if (useful && firstUsefulMs == null) {
      firstUsefulMs = event.tMs
    }

    searches.push({
      tMs: event.tMs,
      triggerId: trigger.id,
      queryText: trigger.queryText,
      candidateCount: scripted.candidates.length,
      semanticOutcome: scripted.semanticOutcome,
      cards,
      stageLatencyMs: {
        assemblerMs,
        retrievalMs,
        trackerMs,
        endToEndMs: firstUsefulMs
      }
    })
  }

  const visibleCardIdsAtEnd = lastCards
    .filter((card) => card.visible)
    .map((card) => card.canonicalVerseId)

  const usefulHit = firstUsefulMs != null
  const abstained = visibleCardIdsAtEnd.length === 0

  return {
    caseId: fixtureCase.id,
    scenarioClass: fixtureCase.scenarioClass,
    split: fixtureCase.split,
    searches,
    operators,
    visibleCardIdsAtEnd,
    timeToUsefulMs: firstUsefulMs,
    usefulHit,
    abstained,
    churnEvents,
    diagnosableFailure: abstained ? diagnosableFailure : null,
    factualOutcome: fixtureCase.expected.factualOutcome,
    traceSchema: LIVE_SCRIPTURE_E2E_TRACE_SCHEMA
  }
}
