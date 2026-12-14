import type { LyricTrackingDocument } from '../types'

export const LYRIC_EVIDENCE_MATCHER_VERSION = 1 as const

export type LyricCandidateScopeMode = 'local' | 'global' | 'explicit'

export interface TranscriptWindow {
  /** Durable ASR text (VRS-138 retrieval/display committed). */
  committedText: string
  /** Unstable suffix; scored separately and never treated as durable. */
  provisionalTail?: string
  languageTag?: string | null
  /** Optional wall / audio clock for diagnostics. */
  tMs?: number
}

export interface LyricCandidateScope {
  mode: LyricCandidateScopeMode
  /** Anchor line id for local neighbourhood search. */
  anchorLineId?: string
  /** How many ordered lines before/after the anchor (local mode). */
  neighbourhoodRadius?: number
  /** Hard cap on candidates scored (global and local). */
  maxCandidates?: number
  /** Explicit candidate line ids (explicit mode). */
  lineIds?: string[]
}

export interface MatchedTokenSpan {
  transcriptTokenIndex: number
  lineTokenIndex: number
  token: string
}

export interface LyricMatchScoreComponents {
  lexical: number
  orderedToken: number
  /** Always present; 0 when semantic is disabled. */
  semantic: number
  /** Present when slideBagEnabled is true. */
  slideBag?: number
}

export interface LyricMatchEvidence {
  definitionId: string
  occurrenceId: string
  slideId: string
  lineId: string
  scope: LyricCandidateScopeMode
  scores: LyricMatchScoreComponents
  /** Combined content score used for ranking (semantic weighted only when enabled). */
  contentScore: number
  matchedSpans: MatchedTokenSpan[]
  missingLineTokens: string[]
  usedProvisional: boolean
  configurationVersion: typeof LYRIC_EVIDENCE_MATCHER_VERSION
  matchLatencyMs: number
}

export interface LyricEvidenceMatcherConfig {
  languageTag?: string | null
  /** Max transcript tokens considered (hard bound). */
  maxWindowTokens?: number
  /** Max evidence rows returned. */
  maxResults?: number
  /** Local neighbourhood radius default. */
  defaultNeighbourhoodRadius?: number
  /** Default max candidates scored. */
  defaultMaxCandidates?: number
  /** Strip common English fillers from transcript matching text. */
  stripFillers?: boolean
  /** Weight for ordered-token component in contentScore. */
  orderedTokenWeight?: number
  /** Weight for lexical (edit) component. */
  lexicalWeight?: number
  /** Weight for semantic component; ignored when semanticEnabled is false. */
  semanticWeight?: number
  /** Semantic evidence off unless VRS-164 justifies enabling. */
  semanticEnabled?: boolean
  /** Max cached line feature entries per source revision. */
  maxCachedLines?: number
  /** Enable order-insensitive slide-level bag-of-distinctive-words + phoneticKey scoring. Default false. */
  slideBagEnabled?: boolean
  /** Minimum overlapping distinctive phonetic keys required to score a slide bag. Default 2. */
  slideBagMinMatchedTokens?: number
  /** Optional custom stop-word list for slide-bag scoring. */
  slideBagStopWords?: readonly string[]
}

export interface LyricLineFeatures {
  lineId: string
  matchingText: string
  tokens: string[]
  sourceRevision: string
}

export interface LyricEvidenceMatcher {
  /**
   * Pure match: does not mutate document, tracker, Preview, or Live.
   * Results are deterministically ordered by contentScore desc, then lineId asc.
   */
  match(
    window: TranscriptWindow,
    document: LyricTrackingDocument,
    scope: LyricCandidateScope
  ): LyricMatchEvidence[]

  /** Drop cached features (revision / model change). */
  invalidateCache(sourceRevision?: string): void
}

export const DEFAULT_EVIDENCE_MATCHER_CONFIG: Required<
  Omit<LyricEvidenceMatcherConfig, 'languageTag' | 'slideBagStopWords'>
> & { languageTag: string | null; slideBagStopWords: readonly string[] | undefined } = {
  languageTag: null,
  maxWindowTokens: 48,
  maxResults: 16,
  defaultNeighbourhoodRadius: 8,
  defaultMaxCandidates: 64,
  stripFillers: true,
  orderedTokenWeight: 0.55,
  lexicalWeight: 0.45,
  semanticWeight: 0.15,
  semanticEnabled: false,
  maxCachedLines: 512,
  slideBagEnabled: false,
  slideBagMinMatchedTokens: 2,
  slideBagStopWords: undefined
}
