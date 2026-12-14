import type { LyricTrackingDocument } from '../types'
import { resolveCandidateLines, type CandidateLineRef } from './candidateScope'
import { LyricFeatureCache } from './featureCache'
import { normalizeMatchText } from './normalizeMatchText'
import { disabledSemanticAdapter, type SemanticScoreAdapter } from './semanticAdapter'
import {
  DEFAULT_WORSHIP_STOP_WORDS,
  extractDistinctivePhoneticTokens,
  phoneticKey,
  scoreSlideBagOverlap
} from './slideBagEvidence'
import { scoreEditSimilarity, scoreOrderedTokenOverlap } from './tokenEvidence'
import type {
  LyricEvidenceMatcher,
  LyricEvidenceMatcherConfig,
  LyricLineFeatures,
  LyricMatchEvidence,
  TranscriptWindow
} from './types'
import {
  DEFAULT_EVIDENCE_MATCHER_CONFIG,
  LYRIC_EVIDENCE_MATCHER_VERSION,
  type LyricCandidateScope
} from './types'

export interface LexicalEvidenceMatcherOptions {
  config?: LyricEvidenceMatcherConfig
  semanticAdapter?: SemanticScoreAdapter
}

function mergeConfig(config?: LyricEvidenceMatcherConfig): Required<
  Omit<LyricEvidenceMatcherConfig, 'languageTag' | 'slideBagStopWords'>
> & {
  languageTag: string | null
  slideBagStopWords: readonly string[] | undefined
} {
  return {
    ...DEFAULT_EVIDENCE_MATCHER_CONFIG,
    ...config,
    languageTag: config?.languageTag ?? DEFAULT_EVIDENCE_MATCHER_CONFIG.languageTag,
    slideBagStopWords:
      config?.slideBagStopWords ?? DEFAULT_EVIDENCE_MATCHER_CONFIG.slideBagStopWords
  }
}

export class LexicalEvidenceMatcher implements LyricEvidenceMatcher {
  private readonly config: ReturnType<typeof mergeConfig>
  private readonly cache: LyricFeatureCache
  private readonly semanticAdapter: SemanticScoreAdapter
  private readonly slideBagStopWords: ReadonlySet<string>
  private slideBagIndex: {
    document: LyricTrackingDocument
    sourceRevision: string
    bagsBySlideId: Map<string, Set<string>>
  } | null = null
  private recoveryIndex: {
    document: LyricTrackingDocument
    candidates: CandidateLineRef[]
    postings: Map<string, CandidateLineRef[]> | null
  } | null = null

  constructor(options?: LexicalEvidenceMatcherOptions) {
    this.config = mergeConfig(options?.config)
    this.cache = new LyricFeatureCache(this.config.maxCachedLines)
    this.semanticAdapter =
      this.config.semanticEnabled && options?.semanticAdapter
        ? options.semanticAdapter
        : disabledSemanticAdapter
    this.slideBagStopWords = this.config.slideBagStopWords
      ? new Set(this.config.slideBagStopWords.map((w) => w.toLowerCase().trim()).filter(Boolean))
      : DEFAULT_WORSHIP_STOP_WORDS
  }

  invalidateCache(sourceRevision?: string): void {
    this.cache.clear(sourceRevision)
    if (!sourceRevision || this.recoveryIndex?.document.sourceRevision === sourceRevision) {
      this.recoveryIndex = null
    }
    if (!sourceRevision || this.slideBagIndex?.sourceRevision === sourceRevision) {
      this.slideBagIndex = null
    }
  }

  match(
    window: TranscriptWindow,
    document: LyricTrackingDocument,
    scope: LyricCandidateScope
  ): LyricMatchEvidence[] {
    const started = Date.now()
    const languageTag = window.languageTag ?? this.config.languageTag

    const committed = normalizeMatchText(window.committedText, {
      languageTag,
      stripFillers: this.config.stripFillers,
      maxTokens: this.config.maxWindowTokens
    })

    const provisionalRaw = window.provisionalTail ?? ''
    const provisional = normalizeMatchText(provisionalRaw, {
      languageTag,
      stripFillers: this.config.stripFillers,
      maxTokens: Math.min(16, this.config.maxWindowTokens)
    })

    const useProvisional = committed.tokens.length === 0 && provisional.tokens.length > 0
    const query = useProvisional ? provisional : committed

    if (query.tokens.length === 0) {
      return []
    }

    const queryBag = this.config.slideBagEnabled
      ? extractDistinctivePhoneticTokens(query.tokens, this.slideBagStopWords)
      : null

    const candidates =
      scope.mode === 'global'
        ? this.recoveryCandidates(
            document,
            query.tokens,
            scope.maxCandidates ?? this.config.defaultMaxCandidates,
            queryBag
          )
        : resolveCandidateLines(document, scope)
    const evidence: LyricMatchEvidence[] = []

    for (const candidate of candidates) {
      const features = this.getOrBuildFeatures(document, candidate.lineId)
      if (!features || features.tokens.length === 0) continue

      const ordered = scoreOrderedTokenOverlap(query.tokens, features.tokens)
      const lexical = scoreEditSimilarity(query.text, features.matchingText)
      let semantic = 0
      if (this.config.semanticEnabled) {
        semantic = this.semanticAdapter.score(query.text, features.matchingText) ?? 0
      }

      const baseScore = this.combineScores(lexical, ordered.score, semantic)
      const slideBag =
        queryBag !== null
          ? scoreSlideBagOverlap(
              queryBag,
              this.getOrBuildSlideBag(document, candidate.slideId),
              this.config.slideBagMinMatchedTokens
            )
          : undefined
      const contentScore = slideBag !== undefined ? Math.max(baseScore, slideBag) : baseScore

      evidence.push({
        definitionId: candidate.definitionId,
        occurrenceId: candidate.occurrenceId,
        slideId: candidate.slideId,
        lineId: candidate.lineId,
        scope: scope.mode,
        scores: {
          lexical,
          orderedToken: ordered.score,
          semantic,
          ...(slideBag !== undefined ? { slideBag } : {})
        },
        contentScore,
        matchedSpans: ordered.matchedSpans,
        missingLineTokens: ordered.missingLineTokens,
        usedProvisional: useProvisional,
        configurationVersion: LYRIC_EVIDENCE_MATCHER_VERSION,
        matchLatencyMs: 0
      })
    }

    evidence.sort((a, b) => {
      if (b.contentScore !== a.contentScore) return b.contentScore - a.contentScore
      return a.lineId.localeCompare(b.lineId)
    })

    const latency = Date.now() - started
    const bounded = evidence.slice(0, this.config.maxResults).map((row) => ({
      ...row,
      matchLatencyMs: latency
    }))

    return bounded
  }

  private recoveryCandidates(
    document: LyricTrackingDocument,
    tokens: readonly string[],
    limit: number,
    queryBag: ReadonlySet<string> | null = null
  ): CandidateLineRef[] {
    if (this.recoveryIndex?.document !== document) {
      const candidates = resolveCandidateLines(document, {
        mode: 'global',
        maxCandidates: Infinity
      })
      this.recoveryIndex = { document, candidates, postings: null }
    }

    const index = this.recoveryIndex
    const { candidates } = index
    if (candidates.length <= limit) return candidates
    if (!index.postings) {
      const postings = new Map<string, CandidateLineRef[]>()
      for (const candidate of candidates) {
        const features = this.getOrBuildFeatures(document, candidate.lineId)
        const keys = new Set<string>(features?.tokens)
        if (this.config.slideBagEnabled && features) {
          for (const token of features.tokens) {
            const pk = phoneticKey(token)
            if (pk) keys.add(pk)
          }
        }
        for (const token of keys) {
          const entries = postings.get(token) ?? []
          entries.push(candidate)
          postings.set(token, entries)
        }
      }
      index.postings = postings
    }
    const { postings } = index
    const votes = new Map<CandidateLineRef, number>()
    const lookupKeys = new Set<string>(tokens.slice(-12))
    if (queryBag) {
      for (const pk of queryBag) lookupKeys.add(pk)
    }
    for (const token of lookupKeys) {
      const entries = postings.get(token)
      if (!entries) continue
      const weight = 1 / entries.length
      for (const entry of entries) votes.set(entry, (votes.get(entry) ?? 0) + weight)
    }
    const shortlist = [...votes.keys()].sort(
      (a, b) => votes.get(b)! - votes.get(a)! || a.orderedIndex - b.orderedIndex
    )
    if (shortlist.length >= limit) return shortlist.slice(0, limit)
    for (const candidate of candidates) {
      if (!votes.has(candidate)) shortlist.push(candidate)
      if (shortlist.length >= limit) break
    }
    return shortlist
  }

  private combineScores(lexical: number, orderedToken: number, semantic: number): number {
    const { lexicalWeight, orderedTokenWeight, semanticWeight, semanticEnabled } = this.config
    if (!semanticEnabled) {
      const total = lexicalWeight + orderedTokenWeight
      return (lexical * lexicalWeight + orderedToken * orderedTokenWeight) / total
    }
    const total = lexicalWeight + orderedTokenWeight + semanticWeight
    return (
      (lexical * lexicalWeight + orderedToken * orderedTokenWeight + semantic * semanticWeight) /
      total
    )
  }

  private getOrBuildFeatures(
    document: LyricTrackingDocument,
    lineId: string
  ): LyricLineFeatures | null {
    const cached = this.cache.get(document.sourceRevision, lineId)
    if (cached) return cached

    const line = document.linesById[lineId]
    if (!line) return null

    const normalized = normalizeMatchText(line.displayText, {
      languageTag: this.config.languageTag,
      stripFillers: false,
      maxTokens: this.config.maxWindowTokens
    })

    const features: LyricLineFeatures = {
      lineId,
      matchingText: normalized.text || line.matchingText,
      tokens:
        normalized.tokens.length > 0
          ? normalized.tokens
          : line.matchingText.split(/\s+/).filter(Boolean),
      sourceRevision: document.sourceRevision
    }
    this.cache.set(features)
    return features
  }

  private getOrBuildSlideBag(document: LyricTrackingDocument, slideId: string): Set<string> {
    if (
      this.slideBagIndex?.document !== document ||
      this.slideBagIndex?.sourceRevision !== document.sourceRevision
    ) {
      this.slideBagIndex = {
        document,
        sourceRevision: document.sourceRevision,
        bagsBySlideId: new Map()
      }
    }
    const existing = this.slideBagIndex.bagsBySlideId.get(slideId)
    if (existing) return existing
    const slide = document.slidesById[slideId]
    const tokens: string[] = []
    if (slide) {
      for (const lineId of slide.lineIds) {
        const features = this.getOrBuildFeatures(document, lineId)
        if (features) tokens.push(...features.tokens)
      }
    }
    const bag = extractDistinctivePhoneticTokens(tokens, this.slideBagStopWords)
    this.slideBagIndex.bagsBySlideId.set(slideId, bag)
    return bag
  }

  /** Test helper — current cache occupancy. */
  cacheSize(): number {
    return this.cache.size()
  }
}

export function createLexicalEvidenceMatcher(
  options?: LexicalEvidenceMatcherOptions
): LyricEvidenceMatcher {
  return new LexicalEvidenceMatcher(options)
}
