/**
 * Deterministic verse-completion follow-along matcher (VRS-347).
 *
 * Preaching-safe design:
 * - Never advances on silence/pause alone.
 * - Tracks only words spoken *after* anchoring on the current live slide (via baseline offset).
 * - Requires either (a) strong tail-of-N match followed by N+1 opening or brief end-of-verse
 *   boundary confirmation, OR (b) strong opening-phrase match on N+1 after sufficient progress in N.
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

/** Count consecutive opening tokens from `opening` matched inside the recent tail of `spoken`. */
function matchOpeningSequence(opening: readonly string[], spoken: readonly string[]): number {
  if (opening.length === 0 || spoken.length === 0) return 0
  let best = 0
  for (let start = 0; start < spoken.length; start += 1) {
    if (spoken[start] !== opening[0]) continue
    let count = 0
    while (
      count < opening.length &&
      start + count < spoken.length &&
      spoken[start + count] === opening[count]
    ) {
      count += 1
    }
    if (count > best) best = count
    if (best === opening.length) break
  }
  return best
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

export class VerseFollowAlongTracker {
  private readonly config: VerseFollowAlongConfig
  private anchor: VerseFollowAlongAnchor | null = null
  private currentTokens: string[] = []
  private tailTokens: string[] = []
  private nextOpeningTokens: string[] = []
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
      this.nextOpeningTokens = []
      this.baselineCommitted = ''
      return
    }
    this.currentTokens = normalizeVerseTokens(anchor.currentVerseText)
    const effectiveTailLen = Math.min(this.config.tailWindowWords, this.currentTokens.length)
    this.tailTokens =
      effectiveTailLen > 0
        ? this.currentTokens.slice(this.currentTokens.length - effectiveTailLen)
        : []
    this.nextOpeningTokens = anchor.nextVerseText
      ? normalizeVerseTokens(anchor.nextVerseText).slice(0, this.config.nextOpeningWords)
      : []
    this.baselineCommitted = anchor.baselineCommittedText ?? ''
  }

  /** Update `nextVerseText` after async fetch without wiping dwell time or speech progress. */
  setNextVerseText(nextVerseText: string | null): void {
    if (!this.anchor) return
    this.anchor = { ...this.anchor, nextVerseText }
    this.nextOpeningTokens = nextVerseText
      ? normalizeVerseTokens(nextVerseText).slice(0, this.config.nextOpeningWords)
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
    const tailCoverage = orderedCoverage(this.tailTokens, recentTokens)
    const currentProgress = orderedCoverage(this.currentTokens, recentTokens)
    const nextOpeningMatches = matchOpeningSequence(this.nextOpeningTokens, recentTokens)

    const tailCompleted = tailCoverage >= tailThreshold

    // Guard 1: Tail of N matched AND opening of N+1 started (highest confidence).
    if (
      tailCompleted &&
      this.nextOpeningTokens.length > 0 &&
      nextOpeningMatches >= Math.min(2, this.nextOpeningTokens.length)
    ) {
      this.lastAdvanceAtMs = nowMs
      this.tailMatchedAtMs = null
      return {
        action: 'advance',
        reason: 'tail_and_next_opening',
        tailCoverage,
        nextOpeningMatches
      }
    }

    // Guard 2: Strong opening match on N+1 after partial progress in N.
    const requiredStrongOpening = Math.min(
      this.config.nextOpeningMinMatch,
      this.nextOpeningTokens.length
    )
    if (
      !isShortVerse &&
      this.nextOpeningTokens.length >= 2 &&
      nextOpeningMatches >= requiredStrongOpening &&
      currentProgress >= this.config.minCurrentProgressForNextJump
    ) {
      this.lastAdvanceAtMs = nowMs
      this.tailMatchedAtMs = null
      return {
        action: 'advance',
        reason: 'next_opening_strong',
        tailCoverage,
        nextOpeningMatches
      }
    }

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
      // Only confirm on a brief boundary when either N+1 is unavailable (end-of-verse
      // single-verse fetch case) or speaker reached the exact end and continued past it.
      if (
        elapsed >= this.config.tailOnlyConfirmMs &&
        (this.nextOpeningTokens.length === 0 || spokeMore)
      ) {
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
