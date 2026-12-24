import type { RetrievalCandidate, RetrievalFusionDebug } from '../retrieval/fusion'
import type { SemanticOutcome } from '../retrieval/semanticReadiness'
import type { VadEvent } from '../audioVad'
import type { TranscriptionHypothesis } from '../transcription'
import type { HydratedCanonicalRef } from '../types'

/** Why a live scripture search was triggered (VRS-142). */
export type SearchTriggerReason =
  | 'meaningful_tokens'
  | 'pause'
  | 'segment_finality'
  | 'max_interval'

export type SearchTriggerTruncationReason =
  | 'none'
  | 'max_words'
  | 'max_chars'
  | 'max_age'
  | 'revision_reset'

export interface SearchTriggerWindowMeta {
  committedLength: number
  provisionalLength: number
  estimatedPauseMs: number
  queryOriginCommittedLength: number
  committedQueryStartOffset: number
  queryWordCount: number
  queryCharCount: number
  precedingSpeechGapMs?: number
  queryAgeMs: number
  truncationReason: SearchTriggerTruncationReason
}

export interface SearchTrigger {
  id: string
  queryText: string
  subQueries?: readonly string[]
  atMs: number
  reason: SearchTriggerReason
  window: SearchTriggerWindowMeta
}

export interface SpeakerMemoryHint {
  readonly speakerLabel: string
  readonly phaseLabel?: string | null
  readonly priorServiceCount: number
  readonly similarity: number
}

export interface SpeakerMemorySuggestionEvent {
  readonly canonicalVerseId: string
  readonly spanEndVerseId: string
  readonly referenceLabel: string
  readonly speakerLabel: string
  readonly phaseLabel?: string | null
  readonly priorServiceCount: number
  readonly similarity: number
}

export type SuggestionCardState = 'current' | 'past'
export type SuggestionGroupRole = 'leader' | 'alternative'

export interface SuggestionCardModel {
  origin?: 'live-detection' | 'manual-recall' | 'memory-hint'
  presentedAtMs?: number
  pinned?: boolean
  canonicalVerseId: string
  spanEndVerseId: string
  referenceLabel: string
  snippet: string
  /** Smoothed normalized promotion score in [0, 1] (VRS-322). */
  score: number
  /** Epoch ms until which an abstaining trigger keeps this card visible (VRS-354). */
  heldUntilMs?: number | null
  /** Lifecycle slot in the strip: active utterance vs demoted past card (VRS-358). */
  cardState?: SuggestionCardState
  /** Shared identifier for candidates produced by the same search trigger (VRS-359). */
  groupId?: string | null
  /** Role within a multi-candidate group (VRS-359). */
  groupRole?: SuggestionGroupRole
  promotionPolicyVersion?: string
  /** Raw RRF retained for diagnostics — not confidence. */
  rawRrfScore?: number
  visible: boolean
  promotedAtMs: number | null
  dwellRemainingMs: number
  /** Present when surfaced proactively from recurring speaker/phase memory (AI-20). */
  memoryHint?: SpeakerMemoryHint
}

export interface HydratedSuggestion extends SuggestionCardModel {
  /** A chapter citation whose first verse is only a starting point for the picker. */
  chapterOnly?: boolean
  hydrated: HydratedCanonicalRef
}

export interface SuggestionTrackerSnapshot {
  cards: SuggestionCardModel[]
  trackerByRef: Record<
    string,
    {
      smoothedScore: number
      rawRrfScore?: number
      promotionValue?: number
      policyVersion?: string
      reasons?: string[]
      visible: boolean
      rank: number
      promotedAtMs: number | null
      lastSeenMs: number
    }
  >
}

export interface LiveAudioDiagnostics {
  droppedFrames: number
  queueLength: number
  queueCapacity: number
  levelRms: number
  consumerPaused: boolean
}

export interface LiveVadDiagnostics {
  enabled: boolean
  inSpeech: boolean
  audioTimeMs: number
  recentEvents: VadEvent[]
}

export interface LiveTranscriptionDiagnostics {
  lastHypothesis: TranscriptionHypothesis | null
  displayCommitted: string
  displayProvisional: string
  retrievalCommitted: string
}

export interface LiveSuggestionDiagnosticsSnapshot {
  schemaVersion: 2
  atMs: number
  lastTrigger: SearchTrigger | null
  triggers: SearchTrigger[]
  lastSearchMs: number | null
  lastCandidateCount: number
  tracker: SuggestionTrackerSnapshot
  retrievalPartialSemantic: boolean
  semanticOutcome: SemanticOutcome | null
  audio: LiveAudioDiagnostics | null
  vad: LiveVadDiagnostics | null
  transcription: LiveTranscriptionDiagnostics | null
  lastFusion: RetrievalFusionDebug | null
  lastCandidates: RetrievalCandidate[]
}

export type LiveRetrievalResult = {
  triggerId: string
  query: string
  candidates: RetrievalCandidate[]
  partialSemantic: boolean
  semanticOutcome?: SemanticOutcome
  searchedAtMs: number
}
