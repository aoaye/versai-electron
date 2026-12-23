import { parseEnglishNumberAt } from '../spokenNumbers'
import { DEFAULT_BOOK_NAMES } from '../englishBookNames'
import type { StabilizedTranscriptSnapshot } from '../transcriptStabilization'
import { segmentSentences } from '../textSegmenter'
import {
  buildBoundedQueryWindow,
  buildSegmentSubQueries,
  mergeAbbreviatedSentences
} from './boundedQueryWindow'
import type { SearchTrigger, SearchTriggerReason, SearchTriggerTruncationReason } from './types'

export interface UtteranceAssemblerConfig {
  /** Minimum ms between emitted triggers. */
  throttleMs: number
  /** Force a trigger if no pause within this interval during continuous speech. */
  maxIntervalMs: number
  /** Minimum new committed characters to count as meaningful. */
  minMeaningfulChars: number
  /** Minimum words before emitting a non-final, non-reference-cue meaningful_tokens trigger (VRS-363). */
  minNonCuePartialWords: number
  /** EMA smoothing factor for inter-word gap estimates (0–1). */
  pauseEmaAlpha: number
  /** Multiplier on EMA pause estimate to detect end-of-phrase. */
  pauseThresholdMultiplier: number
  /** Floor pause estimate in ms. */
  minPauseEstimateMs: number
  /** Maximum words included in a live retrieval query. */
  maxQueryWords: number
  /** Maximum characters included in a live retrieval query. */
  maxQueryChars: number
  /** Maximum age of utterance origin before the query window resets. */
  maxQueryAgeMs: number
}

export const DEFAULT_UTTERANCE_ASSEMBLER_CONFIG: UtteranceAssemblerConfig = {
  throttleMs: 800,
  maxIntervalMs: 12_000,
  minMeaningfulChars: 8,
  minNonCuePartialWords: 4,
  pauseEmaAlpha: 0.25,
  pauseThresholdMultiplier: 1.35,
  minPauseEstimateMs: 280,
  maxQueryWords: 48,
  maxQueryChars: 400,
  maxQueryAgeMs: 90_000
}

export interface UtteranceAssemblerClock {
  nowMs(): number
}

export interface UtteranceAssemblerDeps {
  config?: Partial<UtteranceAssemblerConfig>
  clock?: UtteranceAssemblerClock
  createId?: () => string
}

function defaultClock(): UtteranceAssemblerClock {
  return { nowMs: () => Date.now() }
}

function countWords(text: string): number {
  const trimmed = text.trim()
  if (!trimmed) return 0
  return trimmed.split(/\s+/).filter(Boolean).length
}

const SPOKEN_NUMBER_WORDS =
  'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty'

const ordinalPrefixes = ['', '(?:1|first|1st|i)', '(?:2|second|2nd|ii)', '(?:3|third|3rd|iii)']
const BOOK_PATTERN = [...DEFAULT_BOOK_NAMES, 'Psalm']
  .map((name) => name.replace(/^([123]) /, (_, n: string) => ordinalPrefixes[Number(n)] + ' '))
  .join('|')
  .replaceAll(' ', '\\s+')
const CHAPTER_PATTERN = `\\b(?:${BOOK_PATTERN})\\s+(?:(?:chapter|ch\\.?)\\s+)?(?:\\d+|${SPOKEN_NUMBER_WORDS}|sixty|seventy|eighty|ninety)\\b`
const PROVISIONAL_REFERENCE_CUE_RE = new RegExp(
  CHAPTER_PATTERN +
    '|' +
    `\\b(?:chapter|chapters|ch\\.?|verse|verses|vs?\\.?)\\s+(?:\\d+|${SPOKEN_NUMBER_WORDS})|` +
    `\\b(?:[1-3]\\s+|first\\s+|second\\s+|third\\s+)?[a-z]{2,}\\.?\\s+(?:\\d+\\s*:\\s*\\d+|\\d+\\s+\\d+|\\d{2,4}\\b)|` +
    `\\b(?:[1-3]\\s+|first\\s+|second\\s+|third\\s+)?[a-z]{3,}\\s+(?:${SPOKEN_NUMBER_WORDS})\\s+(?:${SPOKEN_NUMBER_WORDS})\\b`,
  'i'
)

const ORPHAN_VERSE_CONTINUATION_RE = new RegExp(
  `^(?:and\\s+)?(?:verse|verses|vs?\\.?)\\s+(?:\\d+|${SPOKEN_NUMBER_WORDS})\\b`,
  'i'
)

function extractTrailingBookChapterPrefix(priorCommitted: string): string | null {
  const trimmed = priorCommitted.trim()
  if (!trimmed) return null
  const sentences = mergeAbbreviatedSentences(
    segmentSentences(trimmed)
      .map((s) => s.segment.trim())
      .filter(Boolean)
  )
  const lastSentence = (sentences.at(-1) ?? trimmed).replace(/[.!?;,]+$/, '').trim()
  // Keep the most recent book, even when ASR supplied no punctuation between
  // references. Never attach the entire preceding utterance to an orphan verse.
  const matches = [...lastSentence.matchAll(new RegExp(CHAPTER_PATTERN, 'gi'))]
  const last = matches.at(-1)
  if (last) {
    const numberStart = last.index! + last[0].search(/[a-z0-9]+$/i)
    const words = lastSentence.slice(numberStart).split(/[\s:;,.!?]+/, 5)
    const number = parseEnglishNumberAt(words, 0)
    if (!number) return null
    return last[0].slice(0, numberStart - last.index!) + words.slice(0, number.consumed).join(' ')
  }
  // Abbreviated or local book aliases are resolved by the main-process parser.
  return (
    lastSentence
      .match(
        /(?:^|\s)((?:[123]\s+)?[\p{L}]+\.?\s+(?:(?:chapter|ch\.?)\s+)?\d+)\b(?!.*\s[\p{L}]+\s+\d+\b)/iu
      )?.[1]
      ?.trim() ?? null
  )
}

/**
 * Adaptive utterance assembly for live retrieval (VRS-142).
 * Emits throttled SearchTrigger payloads from stabilized transcript tiers.
 */
export class UtteranceAssembler {
  private readonly config: UtteranceAssemblerConfig
  private readonly clock: UtteranceAssemblerClock
  private readonly createId: () => string

  private lastCommitted = ''
  private lastProvisional = ''
  private lastObservedCommitted = ''
  private lastObservedProvisional = ''
  private lastIngestMs = 0
  private lastTriggerMs = 0
  private lastSpeechActivityMs = 0
  private estimatedPauseMs: number
  private triggerCounter = 0
  private queryOriginCommittedLength = 0
  private lastEmittedCommittedLength = 0
  private utteranceStartedMs = 0
  private pendingTruncationReason: SearchTriggerTruncationReason | null = null

  constructor(deps: UtteranceAssemblerDeps = {}) {
    this.config = { ...DEFAULT_UTTERANCE_ASSEMBLER_CONFIG, ...deps.config }
    this.clock = deps.clock ?? defaultClock()
    this.createId = deps.createId ?? (() => `trigger-${++this.triggerCounter}`)
    this.estimatedPauseMs = this.config.minPauseEstimateMs
    const now = this.clock.nowMs()
    this.lastIngestMs = now
    this.lastSpeechActivityMs = now
    this.lastTriggerMs = now - this.config.throttleMs
    this.utteranceStartedMs = now
  }

  reset(): void {
    this.lastCommitted = ''
    this.lastProvisional = ''
    this.lastObservedCommitted = ''
    this.lastObservedProvisional = ''
    this.queryOriginCommittedLength = 0
    this.lastEmittedCommittedLength = 0
    const now = this.clock.nowMs()
    this.lastIngestMs = now
    this.lastSpeechActivityMs = now
    this.lastTriggerMs = now - this.config.throttleMs
    this.estimatedPauseMs = this.config.minPauseEstimateMs
    this.utteranceStartedMs = now
    this.pendingTruncationReason = null
  }

  ingest(snapshot: StabilizedTranscriptSnapshot): SearchTrigger | null {
    const now = this.clock.nowMs()
    const committed = snapshot.retrieval.committedText.trim()
    const provisional = snapshot.display.provisionalTail.trim()

    const gapMs = Math.max(0, now - this.lastIngestMs)
    this.lastIngestMs = now

    // A replacement can be shorter than the previous hypothesis and still name
    // an entirely different passage. Evaluate the replacement as a new query.
    const committedDelta = committed.startsWith(this.lastCommitted)
      ? committed.length - this.lastCommitted.length
      : committed.length
    const hadRevision = snapshot.revision != null
    const wordDelta = countWords(committed) - countWords(this.lastCommitted)

    if (this.shouldResetQueryOrigin(snapshot, committed, hadRevision)) {
      this.queryOriginCommittedLength = 0
      this.lastEmittedCommittedLength = 0
      this.utteranceStartedMs = now
      this.pendingTruncationReason = 'revision_reset'
    } else if (now - this.utteranceStartedMs > this.config.maxQueryAgeMs) {
      this.queryOriginCommittedLength = Math.max(
        this.queryOriginCommittedLength,
        Math.max(0, committed.length - this.config.maxQueryChars)
      )
      this.utteranceStartedMs = now
      this.pendingTruncationReason = 'max_age'
    }

    if (!committed && !provisional) {
      return null
    }

    if (wordDelta > 0 && gapMs > 0) {
      const perWordGap = gapMs / wordDelta
      this.estimatedPauseMs = Math.max(
        this.config.minPauseEstimateMs,
        this.estimatedPauseMs * (1 - this.config.pauseEmaAlpha) +
          perWordGap * this.config.pauseEmaAlpha
      )
    }

    const committedChanged = committed !== this.lastCommitted
    const provisionalChanged = provisional !== this.lastProvisional
    if (committed !== this.lastObservedCommitted || provisional !== this.lastObservedProvisional) {
      this.lastSpeechActivityMs = now
      this.lastObservedCommitted = committed
      this.lastObservedProvisional = provisional
    }

    const pauseThreshold = this.estimatedPauseMs * this.config.pauseThresholdMultiplier
    const sinceSpeech = now - this.lastSpeechActivityMs
    const sinceTrigger = now - this.lastTriggerMs
    const freshCommitted = committed.startsWith(this.lastCommitted)
      ? committed.slice(this.lastCommitted.length)
      : committed
    const hasReferenceCue =
      (committedChanged && PROVISIONAL_REFERENCE_CUE_RE.test(freshCommitted)) ||
      (provisionalChanged && PROVISIONAL_REFERENCE_CUE_RE.test(provisional))

    let reason: SearchTriggerReason | null = null
    if (
      hadRevision &&
      committedChanged &&
      (hasReferenceCue || committedDelta >= this.config.minMeaningfulChars)
    ) {
      reason = 'segment_finality'
    } else if (committedDelta >= this.config.minMeaningfulChars) {
      reason = 'meaningful_tokens'
    } else if (provisionalChanged && PROVISIONAL_REFERENCE_CUE_RE.test(provisional)) {
      reason = 'meaningful_tokens'
    } else if (sinceSpeech >= pauseThreshold && sinceTrigger >= this.config.throttleMs) {
      reason = 'pause'
    } else if (sinceTrigger >= this.config.maxIntervalMs) {
      reason = 'max_interval'
    }

    if (!reason || (!hasReferenceCue && sinceTrigger < this.config.throttleMs)) {
      return null
    }

    const nextQueryOriginCommittedLength =
      snapshot.policyId === 'streaming-direct' && provisional && !committedChanged
        ? committed.length
        : snapshot.policyId === 'streaming-direct' &&
            snapshot.revision?.previousCommitted != null &&
            committed.startsWith(snapshot.revision.previousCommitted)
          ? Math.min(snapshot.revision.previousCommitted.length, this.lastEmittedCommittedLength)
          : this.queryOriginCommittedLength

    const bounded = buildBoundedQueryWindow({
      committed,
      provisional,
      queryOriginCommittedLength: nextQueryOriginCommittedLength,
      maxQueryWords: this.config.maxQueryWords,
      maxQueryChars: this.config.maxQueryChars
    })
    if (!bounded.queryText) {
      return null
    }
    // Suppress short non-final, non-reference-cue fragments (e.g. "Let every man") so the
    // full clause can complete before triggering retrieval, while still allowing pause or
    // max_interval to fire if the speaker stops (VRS-363).
    if (
      reason === 'meaningful_tokens' &&
      !hasReferenceCue &&
      bounded.queryWordCount < this.config.minNonCuePartialWords
    ) {
      if (sinceSpeech >= pauseThreshold && sinceTrigger >= this.config.throttleMs) {
        reason = 'pause'
      } else if (sinceTrigger >= this.config.maxIntervalMs) {
        reason = 'max_interval'
      } else {
        return null
      }
    }

    this.lastCommitted = committed
    this.lastProvisional = provisional
    this.queryOriginCommittedLength = nextQueryOriginCommittedLength

    let subQueries: string[] | undefined
    const orphan =
      snapshot.policyId === 'streaming-direct' &&
      ORPHAN_VERSE_CONTINUATION_RE.test(bounded.queryText)
    const shouldExtractSubQueries =
      orphan ||
      (hadRevision && committedChanged) ||
      bounded.truncationReason === 'max_words' ||
      bounded.truncationReason === 'max_chars'
    if (shouldExtractSubQueries) {
      let scanOrigin =
        snapshot.policyId === 'streaming-direct'
          ? this.queryOriginCommittedLength
          : Math.max(
              this.queryOriginCommittedLength,
              Math.max(0, this.lastEmittedCommittedLength - 120)
            )
      if (
        snapshot.policyId !== 'streaming-direct' &&
        scanOrigin > this.queryOriginCommittedLength &&
        scanOrigin < committed.length &&
        !/\s/.test(committed[scanOrigin - 1] ?? '')
      ) {
        const nextSpace = committed.indexOf(' ', scanOrigin)
        scanOrigin = nextSpace === -1 ? committed.length : nextSpace + 1
      }
      const unsearchedSpan = [committed.slice(scanOrigin), provisional]
        .filter(Boolean)
        .join(' ')
        .trim()
      if (unsearchedSpan) {
        const extracted = buildSegmentSubQueries(unsearchedSpan, {
          maxQueryWords: this.config.maxQueryWords,
          maxQueryChars: this.config.maxQueryChars,
          hasReferenceCue: (segment) => PROVISIONAL_REFERENCE_CUE_RE.test(segment)
        })
        if (
          snapshot.policyId === 'streaming-direct' &&
          ORPHAN_VERSE_CONTINUATION_RE.test(unsearchedSpan) &&
          scanOrigin > 0 &&
          extracted.length > 0
        ) {
          const prefix = extractTrailingBookChapterPrefix(
            committed.slice(Math.max(0, scanOrigin - this.config.maxQueryChars), scanOrigin)
          )
          if (prefix) {
            const anchored = `${prefix} ${extracted[0].replace(/^and\s+/i, '')}`
            extracted[0] = anchored
              .split(/\s+/, this.config.maxQueryWords)
              .join(' ')
              .slice(0, this.config.maxQueryChars)
          }
        }
        if (
          extracted.length > 1 ||
          (extracted.length === 1 && extracted[0] !== bounded.queryText)
        ) {
          subQueries = extracted
        }
      }
    }

    let truncationReason: SearchTriggerTruncationReason =
      this.pendingTruncationReason ?? bounded.truncationReason
    if (
      this.pendingTruncationReason == null &&
      bounded.truncationReason !== 'none' &&
      truncationReason === 'none'
    ) {
      truncationReason = bounded.truncationReason
    }
    this.pendingTruncationReason = null

    this.lastTriggerMs = now
    this.lastEmittedCommittedLength = committed.length
    if (reason === 'pause') {
      this.queryOriginCommittedLength = committed.length
      this.utteranceStartedMs = now
    }

    return {
      id: this.createId(),
      queryText: bounded.queryText,
      ...(subQueries ? { subQueries } : {}),
      atMs: now,
      reason,
      window: {
        ...(snapshot.retrieval.precedingSpeechGapMs !== undefined
          ? { precedingSpeechGapMs: snapshot.retrieval.precedingSpeechGapMs }
          : {}),
        committedLength: committed.length,
        provisionalLength: provisional.length,
        estimatedPauseMs: Math.round(this.estimatedPauseMs),
        queryOriginCommittedLength: bounded.queryOriginCommittedLength,
        committedQueryStartOffset: bounded.committedQueryStartOffset,
        queryWordCount: bounded.queryWordCount,
        queryCharCount: bounded.queryCharCount,
        queryAgeMs: Math.max(0, now - this.utteranceStartedMs),
        truncationReason
      }
    }
  }

  private shouldResetQueryOrigin(
    snapshot: StabilizedTranscriptSnapshot,
    committed: string,
    hadRevision: boolean
  ): boolean {
    if (!this.lastCommitted) return false
    if (committed.length < this.lastCommitted.length) return true
    if (hadRevision && snapshot.revision) {
      const previous = snapshot.revision.previousCommitted.trim()
      if (previous && committed !== previous && !committed.startsWith(previous)) {
        return true
      }
    }
    if (this.lastCommitted && !committed.startsWith(this.lastCommitted)) {
      return true
    }
    return false
  }
}
