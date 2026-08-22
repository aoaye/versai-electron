import type { RetrievalCandidate } from '../retrieval/fusion'
import type { HydratedCanonicalRef } from '../types'

/** Why a live scripture search was triggered (VRS-142). */
export type SearchTriggerReason =
  | 'meaningful_tokens'
  | 'pause'
  | 'segment_finality'
  | 'max_interval'

export interface SearchTriggerWindowMeta {
  committedLength: number
  provisionalLength: number
  estimatedPauseMs: number
}

export interface SearchTrigger {
  id: string
  queryText: string
  atMs: number
  reason: SearchTriggerReason
  window: SearchTriggerWindowMeta
}

export interface SuggestionCardModel {
  canonicalVerseId: string
  spanEndVerseId: string
  referenceLabel: string
  snippet: string
  score: number
  visible: boolean
  promotedAtMs: number | null
  dwellRemainingMs: number
}

export interface HydratedSuggestion extends SuggestionCardModel {
  hydrated: HydratedCanonicalRef
}

export interface SuggestionTrackerSnapshot {
  cards: SuggestionCardModel[]
  trackerByRef: Record<
    string,
    {
      smoothedScore: number
      visible: boolean
      rank: number
      promotedAtMs: number | null
      lastSeenMs: number
    }
  >
}

export interface LiveSuggestionDiagnosticsSnapshot {
  atMs: number
  lastTrigger: SearchTrigger | null
  triggers: SearchTrigger[]
  lastSearchMs: number | null
  lastCandidateCount: number
  tracker: SuggestionTrackerSnapshot
  retrievalPartialSemantic: boolean
  droppedFrames?: number
}

export type LiveRetrievalResult = {
  triggerId: string
  query: string
  candidates: RetrievalCandidate[]
  partialSemantic: boolean
  searchedAtMs: number
}
