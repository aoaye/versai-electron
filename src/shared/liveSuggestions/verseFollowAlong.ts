/**
 * Deterministic verse-completion follow-along matcher (VRS-347).
 *
 * Preaching-safe design:
 * - Never advances on silence/pause alone.
 * - Tracks only words spoken *after* anchoring on the current live slide (via baseline offset).
 * - Requires either (a) strong tail-of-N match followed by N+1 opening (or confirmed end when the next text is unknown), OR (b) strong opening-phrase match on N+1 after sufficient progress in N.
 * - Enforces dwell + cooldown hysteresis so ASR revisions or repeated phrases never double-advance.
 */

export type ScriptureFollowAlongMode = 'off' | 'pre-stage' | 'auto-advance'

export function normalizeScriptureFollowAlongMode(raw: unknown): ScriptureFollowAlongMode {
  return raw === 'pre-stage' || raw === 'auto-advance' ? raw : 'off'
}

export interface VerseFollowAlongAnchor {
  readonly slideId: string
  readonly currentVerseText: string
  readonly nextVerseText: string | null
  readonly anchoredAtMs: number
  /** Optional committed text length at anchor time so prior verse words are ignored. */
  readonly baselineCommittedText?: string
}

export interface VerseFollowAlongConfig {
  readonly tailWindowWords: number
  readonly tailCoverageThreshold: number
  readonly nextOpeningWords: number
  readonly nextOpeningMinMatch: number
  readonly minCurrentProgressForNextJump: number
  readonly advanceCooldownMs: number
  readonly minDwellAfterAnchorMs: number
  readonly tailOnlyConfirmMs: number
  readonly recentSearchWords: number
}

export const DEFAULT_VERSE_FOLLOW_ALONG_CONFIG: VerseFollowAlongConfig = {
  tailWindowWords: 6,
  tailCoverageThreshold: 0.7,
  nextOpeningWords: 4,
  nextOpeningMinMatch: 3,
  minCurrentProgressForNextJump: 0.35,
  advanceCooldownMs: 1800,
  minDwellAfterAnchorMs: 900,
  tailOnlyConfirmMs: 650,
  recentSearchWords: 32
}

export type VerseFollowAlongDecision =
  | {
      readonly action: 'none'
      readonly reason: string
      readonly tailCoverage: number
      readonly nextOpeningMatches: number
    }
  | {
      readonly action: 'advance'
      /** Ordered evidence through the next opening, excluding later commentary. */
      readonly matchedSpeech?: string
      readonly reason: 'tail_and_next_opening' | 'next_opening_strong' | 'tail_completed_boundary'
      readonly tailCoverage: number
      readonly nextOpeningMatches: number
    }

const CONTINUOUS_MARKER_RE = /\[\s*\d+\s*\]/g
const DIACRITICS_RE = /\p{M}+/gu
const NON_WORD_RE = /[^\p{L}\p{N}'\s]+/gu
const APOSTROPHE_RE = /[\u2018\u2019]/g

/** Normalize spoken or scripture text into lowercase alphanumeric tokens. */
export function normalizeVerseTokens(raw: string): string[] {
  if (!raw) return []
  const cleaned = raw
    .replace(CONTINUOUS_MARKER_RE, ' ')
    .normalize('NFKD')
    .replace(DIACRITICS_RE, '')
    .replace(APOSTROPHE_RE, "'")
    .toLowerCase()
    .replace(NON_WORD_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return []
  return cleaned
    .split(' ')
    .map((tok) => tok.replace(/^'+|'+$/g, ''))
    .filter(Boolean)
}

/** Compute ordered subsequence coverage of `target` tokens inside `spoken` tokens in [0, 1]. */
function orderedCoverage(target: readonly string[], spoken: readonly string[]): number {
  if (target.length === 0 || spoken.length === 0) return 0
  let tIdx = 0
  for (let sIdx = 0; sIdx < spoken.length && tIdx < target.length; sIdx += 1) {
    if (spoken[sIdx] === target[tIdx]) {
      tIdx += 1
    }
  }
  return tIdx / target.length
}

// Allow one missing interior word in a normal-length tail. Keep its final
// word mandatory so a repeated boundary word cannot count for both verses.
function tailScore(target: readonly string[], spoken: readonly string[]): number {
  const best = orderedCoverage(target, spoken)
  if (best === 1 || target.length < 4) return best
  for (let skip = 0; skip < target.length - 1; skip++) {
    const shorter = target.filter((_, i) => i !== skip)
    if (orderedCoverage(shorter, spoken) === 1) return shorter.length / target.length
  }
  return 0
}

const MAX_SPOKEN_TAIL_CHARS = 600

function boundedSpokenTail(text: string): string {
  if (text.length <= MAX_SPOKEN_TAIL_CHARS) return text
  const sliced = text.slice(text.length - MAX_SPOKEN_TAIL_CHARS)
  const firstSpace = sliced.indexOf(' ')
  return firstSpace > 0 ? sliced.slice(firstSpace + 1) : sliced
}

function sliceAfterBaseline(committedText: string, baselineText: string): string {
  if (!baselineText) return committedText
  if (committedText.startsWith(baselineText)) {
    return committedText.slice(baselineText.length)
  }
  // If ASR revised earlier text, anchor on the trailing tail of baselineText if present.
  const anchorTail = baselineText.trim().slice(-24)
  if (anchorTail.length >= 8) {
    const tailIdx = committedText.lastIndexOf(anchorTail)
    if (tailIdx !== -1) {
      return committedText.slice(tailIdx + anchorTail.length)
    }
  }
  // Compare shared prefix. If committedText was reset/cleared (low overlap with baseline),
  // treat all of committedText as fresh speech rather than blinding the tracker.
  const limit = Math.min(committedText.length, baselineText.length)
  let shared = 0
  while (shared < limit && committedText[shared] === baselineText[shared]) shared += 1
  if (shared < Math.floor(baselineText.length * 0.5)) return committedText
  return committedText.slice(shared)
}

export type VerseSpeechEvidence = {
  previous: string
  current: string
  anchor: string
  history: readonly string[]
}

function occurrences(text: string, phrase: string): number {
  const words = ' ' + text + ' '
  const needle = ' ' + phrase + ' '
  let count = 0
  for (let i = words.indexOf(needle); i >= 0; i = words.indexOf(needle, i + 1)) count++
  return count
}

export class VerseFollowAlongTracker {
  private readonly config: VerseFollowAlongConfig
  private anchor: VerseFollowAlongAnchor | null = null
  private currentTokens: string[] = []
  private tailTokens: string[] = []
  private nextTokens: string[] = []
  private baselineCommitted = ''
  private lastAdvanceAtMs = -Infinity
  private tailMatchedAtMs: number | null = null
  private tailMatchedTokenCount = 0

  constructor(config: Partial<VerseFollowAlongConfig> = {}) {
    this.config = { ...DEFAULT_VERSE_FOLLOW_ALONG_CONFIG, ...config }
  }

  getAnchorSlideId(): string | null {
    return this.anchor?.slideId ?? null
  }

  reset(anchor: VerseFollowAlongAnchor | null): void {
    this.anchor = anchor
    this.tailMatchedAtMs = null
    this.tailMatchedTokenCount = 0
    if (!anchor) {
      this.currentTokens = []
      this.tailTokens = []
      this.nextTokens = []
      this.baselineCommitted = ''
      return
    }
    this.currentTokens = normalizeVerseTokens(anchor.currentVerseText)
    const effectiveTailLen = Math.min(this.config.tailWindowWords, this.currentTokens.length)
    this.tailTokens =
      effectiveTailLen > 0
        ? this.currentTokens.slice(this.currentTokens.length - effectiveTailLen)
        : []
    this.setNextVerseText(anchor.nextVerseText)
    this.baselineCommitted = anchor.baselineCommittedText ?? ''
  }

  /** Update `nextVerseText` after async fetch without wiping dwell time or speech progress. */
  setNextVerseText(nextVerseText: string | null): void {
    if (!this.anchor) return
    this.anchor = { ...this.anchor, nextVerseText }
    this.nextTokens = nextVerseText
      ? normalizeVerseTokens(nextVerseText).slice(0, this.config.recentSearchWords)
      : []
  }

  /** Record the latest committedText length/value when anchoring without a pre-supplied baseline. */
  setBaselineCommittedText(text: string): void {
    this.baselineCommitted = text
  }

  ingest(input: {
    committedText: string
    provisionalTail: string
    nowMs: number
    /** Full bounded snapshots include speech displaced across a take by late finals. */
    evidence?: VerseSpeechEvidence
    requireRetainedIn?: string
  }): VerseFollowAlongDecision {
    if (!this.anchor || this.currentTokens.length === 0) {
      return { action: 'none', reason: 'no_anchor', tailCoverage: 0, nextOpeningMatches: 0 }
    }

    const { nowMs } = input
    if (nowMs - this.lastAdvanceAtMs < this.config.advanceCooldownMs) {
      return { action: 'none', reason: 'cooldown', tailCoverage: 0, nextOpeningMatches: 0 }
    }
    if (nowMs - this.anchor.anchoredAtMs < this.config.minDwellAfterAnchorMs) {
      return { action: 'none', reason: 'min_dwell', tailCoverage: 0, nextOpeningMatches: 0 }
    }

    const newCommitted = sliceAfterBaseline(input.committedText, this.baselineCommitted)
    const combinedSpoken = boundedSpokenTail(`${newCommitted} ${input.provisionalTail}`.trim())
    const spokenTokens = normalizeVerseTokens(combinedSpoken)
    if (spokenTokens.length === 0) {
      return { action: 'none', reason: 'no_new_speech', tailCoverage: 0, nextOpeningMatches: 0 }
    }

    const recentTokens =
      spokenTokens.length > this.config.recentSearchWords
        ? spokenTokens.slice(spokenTokens.length - this.config.recentSearchWords)
        : spokenTokens

    const isShortVerse = this.currentTokens.length <= 3
    const tailThreshold = isShortVerse ? 1.0 : this.config.tailCoverageThreshold
    let nextOpeningMatches = 0
    const opening = this.nextTokens.slice(0, this.config.nextOpeningWords)

    // Score each possible split separately. A later repeat can be the real
    // opening even when the same phrase occurred earlier in the reading.
    for (let split = recentTokens.length - 1; split > 0 && opening.length; split--) {
      if (recentTokens[split] !== opening[0]) continue
      let count = 1
      while (count < opening.length && recentTokens[split + count] === opening[count]) count++
      nextOpeningMatches = Math.max(nextOpeningMatches, count)
      if (count < Math.min(2, opening.length)) continue
      // Do not let commentary revive a match from dwell, cooldown or a
      // previous failed lookup. Genuine continuation may extend past word four.
      let end = split + count
      while (end < recentTokens.length && recentTokens[end] === this.nextTokens[end - split]) end++
      if (input.evidence) {
        const { previous, current, anchor, history } = input.evidence
        const phrase = recentTokens.slice(split, end).join(' ')
        const openingPhrase = recentTokens.slice(split, split + Math.min(2, count)).join(' ')
        // A correction can shift both ends of a partial, leaving the middle
        // unchanged. Count the matched phrase, not changed transcript length.
        if (
          occurrences(current, phrase) <= occurrences(previous, phrase) ||
          history.some(
            (snapshot) => occurrences(current, phrase) <= occurrences(snapshot, phrase)
          ) ||
          occurrences(current, openingPhrase) <= occurrences(anchor, openingPhrase)
        )
          continue
      }
      const before = recentTokens.slice(0, split)
      const tailCoverage = tailScore(this.tailTokens, before)
      const completed = tailCoverage >= tailThreshold
      const strong =
        !isShortVerse &&
        opening.length >= 2 &&
        count >= Math.min(this.config.nextOpeningMinMatch, opening.length) &&
        orderedCoverage(this.currentTokens, before) >= this.config.minCurrentProgressForNextJump
      if (!completed && !strong) continue
      // Only retain the words needed for the decision. ASR may correct
      // commentary before or after this span while the translation loads.
      let start = 0
      while (start + 1 < split) {
        const suffix = before.slice(start + 1)
        if (
          completed
            ? tailScore(this.tailTokens, suffix) < tailThreshold
            : orderedCoverage(this.currentTokens, suffix) <
              this.config.minCurrentProgressForNextJump
        )
          break
        start++
      }
      const matchedSpeech = recentTokens.slice(start, end).join(' ')
      if (
        input.requireRetainedIn !== undefined &&
        !occurrences(input.requireRetainedIn, matchedSpeech)
      )
        continue
      this.lastAdvanceAtMs = nowMs
      this.tailMatchedAtMs = null
      return {
        action: 'advance',
        matchedSpeech,
        reason: completed ? 'tail_and_next_opening' : 'next_opening_strong',
        tailCoverage,
        nextOpeningMatches: count
      }
    }

    const tailCoverage = tailScore(this.tailTokens, recentTokens)
    // With a known next verse, commentary after a quote is not evidence.
    const tailCompleted = opening.length === 0 && tailCoverage >= tailThreshold

    // Guard 3: Tail of N completed and held across a brief confirmation window.
    // Never advances on silence alone — tail itself MUST have been spoken and confirmed.
    if (tailCompleted) {
      if (this.tailMatchedAtMs === null) {
        this.tailMatchedAtMs = nowMs
        this.tailMatchedTokenCount = spokenTokens.length
        return {
          action: 'none',
          reason: 'awaiting_tail_confirm',
          tailCoverage,
          nextOpeningMatches
        }
      }
      const elapsed = nowMs - this.tailMatchedAtMs
      const spokeMore = spokenTokens.length > this.tailMatchedTokenCount
      if (elapsed >= this.config.tailOnlyConfirmMs && spokeMore) {
        this.lastAdvanceAtMs = nowMs
        this.tailMatchedAtMs = null
        return {
          action: 'advance',
          reason: 'tail_completed_boundary',
          tailCoverage,
          nextOpeningMatches
        }
      }
    } else {
      this.tailMatchedAtMs = null
      this.tailMatchedTokenCount = 0
    }

    return {
      action: 'none',
      reason: 'in_progress',
      tailCoverage,
      nextOpeningMatches
    }
  }
}
