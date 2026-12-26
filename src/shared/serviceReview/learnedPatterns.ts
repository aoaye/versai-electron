/**
 * Pure contracts, seasonal decay scoring, and strict live-hint gating for
 * learned service patterns (VRS-464).
 */

export const LEARNED_PATTERN_KINDS = [
  'speaker_translation',
  'spelling_correction',
  'custom_term',
  'opening_passage',
  'theme_cooccurrence'
] as const
export type LearnedPatternKind = (typeof LEARNED_PATTERN_KINDS)[number]

export const RECENCY_BUCKETS = ['active', 'recent_weeks', 'archive'] as const
export type RecencyBucket = (typeof RECENCY_BUCKETS)[number]

export interface LearnedPatternEvidence {
  readonly serviceRunId: string
  readonly label: string
  readonly observedAtMs: number
}

export interface LearnedPatternRecord {
  readonly id: string
  readonly patternKey: string
  readonly kind: LearnedPatternKind
  readonly subjectKey: string
  readonly subjectLabel: string
  readonly valueKey: string
  readonly valueLabel: string
  readonly recencyBucket: RecencyBucket
  readonly recurrenceCount: number
  readonly seasonalScore: number
  readonly validFrom: number
  readonly validUntil: number | null
  readonly overrideValue: string | null
  readonly dismissedAt: number | null
  readonly evidence: readonly LearnedPatternEvidence[]
  readonly updatedAt: number
}

export interface LivePatternHint {
  readonly patternId: string
  readonly patternKey: string
  readonly kind: LearnedPatternKind
  readonly subjectLabel: string
  readonly suggestedValue: string
  readonly score: number
  /** VRS-464 invariant: quiet advisory hint only, never automatic Live mutation. */
  readonly advisoryOnly: true
}

const DAY_MS = 86_400_000
const ACTIVE_WINDOW_DAYS = 7
const RECENT_WEEKS_DAYS = 42
const DECAY_HALF_LIFE_DAYS = 60
const SEASONAL_WINDOW_DAYS = 21

/** Separate active context (<= 7d), recent weeks (<= 42d), and archive (> 42d). */
export function classifyRecencyBucket(observedAtMs: number, nowMs: number): RecencyBucket {
  const ageDays = Math.max(0, (nowMs - observedAtMs) / DAY_MS)
  if (ageDays <= ACTIVE_WINDOW_DAYS) return 'active'
  if (ageDays <= RECENT_WEEKS_DAYS) return 'recent_weeks'
  return 'archive'
}

function dayOfYear(ms: number): number {
  const d = new Date(ms)
  const start = Date.UTC(d.getUTCFullYear(), 0, 1)
  return Math.floor(
    (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - start) / DAY_MS
  )
}

function circularDayDistance(dayA: number, dayB: number): number {
  const raw = Math.abs(dayA - dayB)
  return Math.min(raw, 365 - raw)
}

/**
 * Computes recency-decayed recurrence score with an annual seasonal boost
 * when prior occurrences align within +/-21 calendar days (e.g. Advent, Easter).
 */
export function computeSeasonalDecayScore(
  observedTimestampsMs: readonly number[],
  nowMs: number
): number {
  if (observedTimestampsMs.length === 0) return 0
  const todayDoy = dayOfYear(nowMs)
  let total = 0
  for (const ts of observedTimestampsMs) {
    const ageDays = Math.max(0, (nowMs - ts) / DAY_MS)
    const decay = Math.pow(0.5, ageDays / DECAY_HALF_LIFE_DAYS)
    const seasonalMatch =
      ageDays >= 300 && circularDayDistance(dayOfYear(ts), todayDoy) <= SEASONAL_WINDOW_DAYS
    const seasonalBoost = seasonalMatch ? 0.65 : 0
    total += Math.max(decay, seasonalBoost)
  }
  return Math.round(total * 1000) / 1000
}

/**
 * Strictly gates quiet live hints:
 * - Unknown or unverified active speakers ALWAYS return null.
 * - Dismissed or closed (`validUntil != null`) patterns ALWAYS return null.
 * - Translation hints require a validated installed translation ID.
 * - Never triggers automatic Live changes (`advisoryOnly: true`).
 */
export function evaluateLivePatternHint(input: {
  activeSpeakerPersonId: string | null | undefined
  speakerVerified: boolean
  installedTranslationIds: readonly string[]
  patterns: readonly LearnedPatternRecord[]
  minScore?: number
}): LivePatternHint | null {
  const personId = input.activeSpeakerPersonId?.trim()
  if (!personId || !input.speakerVerified) return null

  const installedSet = new Set(input.installedTranslationIds.map((t) => t.trim().toUpperCase()))
  const minScore = input.minScore ?? 0.5

  let best: LivePatternHint | null = null
  for (const p of input.patterns) {
    if (p.validUntil !== null) continue
    if (p.dismissedAt !== null) continue
    if (p.subjectKey !== personId) continue
    if (p.seasonalScore < minScore) continue

    const effectiveValue = (p.overrideValue?.trim() || p.valueLabel).trim()
    if (!effectiveValue) continue

    if (p.kind === 'speaker_translation') {
      const code = (p.overrideValue?.trim() || p.valueKey).trim().toUpperCase()
      if (!installedSet.has(code)) continue
    }

    if (!best || p.seasonalScore > best.score) {
      best = {
        patternId: p.id,
        patternKey: p.patternKey,
        kind: p.kind,
        subjectLabel: p.subjectLabel,
        suggestedValue: effectiveValue,
        score: p.seasonalScore,
        advisoryOnly: true
      }
    }
  }
  return best
}
