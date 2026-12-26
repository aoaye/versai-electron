/**
 * Isolated shadow-mode benchmark harness for contextual voice directives (VRS-461).
 *
 * ZERO presentation capability: this module never imports presentation, output,
 * audio, or IPC stores. It replays completed phrases against pluggable classifiers
 * and compares explicit rules, cached intent example similarity, filtered SLM, and
 * unfiltered SLM hooks.
 */

import {
  detectVoiceNavigationCue,
  VOICE_CUE_COOLDOWN_MS,
  VoiceNavigationCueGuard,
  type VoiceNavigationIntent
} from './voiceNavigationCues'
import { matchInstalledTranslation, type InstalledTranslationInfo } from './translationMentions'

export type DirectiveCategory =
  'positive' | 'negative' | 'quoted' | 'negated' | 'corrected' | 'commentary' | 'compound'

export interface ExpectedDirective {
  readonly type: VoiceNavigationIntent['type'] | 'compound_verse_translation'
  readonly chapter?: number
  readonly verse?: number
  readonly translation?: string
}

export interface VoiceDirectiveExample {
  readonly id: string
  readonly category: DirectiveCategory
  readonly utterance: string
  readonly utteranceId?: string
  readonly elapsedMs: number
  readonly isScriptureLive: boolean
  readonly liveScriptureRef: string | null
  readonly recentSpeech?: string
  readonly historyRefs?: readonly string[]
  readonly installedTranslations?: readonly InstalledTranslationInfo[]
  readonly expected: ExpectedDirective | null
}

export interface ShadowDirectiveCandidate {
  readonly decision: 'execute_shadow' | 'suggest' | 'abstain'
  readonly intent: ExpectedDirective | null
  readonly confidence: number
  readonly reason: string
}

export interface ShadowClassifierThresholds {
  readonly executeThreshold?: number
  readonly suggestThreshold?: number
}

export interface ShadowModeClassifier {
  readonly id: string
  readonly description: string
  readonly classify: (example: VoiceDirectiveExample) => ShadowDirectiveCandidate
}

export interface ReplayExampleOutcome {
  readonly id: string
  readonly category: DirectiveCategory
  readonly expected: ExpectedDirective | null
  readonly predicted: ExpectedDirective | null
  readonly decision: ShadowDirectiveCandidate['decision']
  readonly confidence: number
  readonly suppressedByGuard: boolean
  readonly intentCorrect: boolean
  readonly slotCorrect: boolean
  readonly falseActivation: boolean
  readonly miss: boolean
  readonly latencyMs: number
  readonly reason: string
}

export interface ApproachBenchmarkReport {
  readonly classifierId: string
  readonly description: string
  readonly totalExamples: number
  readonly simulatedHours: number
  readonly falseActivations: number
  readonly falseActivationsPerHour: number
  readonly misses: number
  readonly intentAccuracy: number
  readonly slotAccuracy: number
  readonly suggestedCount: number
  readonly suppressedCount: number
  readonly latencyP50Ms: number
  readonly latencyP95Ms: number
  readonly cpuTimeMs: number
  readonly rssDeltaBytes: number
  readonly outcomes: readonly ReplayExampleOutcome[]
}

export interface FilterComparisonSummary {
  readonly unfilteredClassifierId: string
  readonly filteredClassifierId: string
  readonly missesIntroducedByFilter: readonly string[]
  readonly falseActivationsPreventedByFilter: readonly string[]
}

export const DEFAULT_BENCHMARK_TRANSLATIONS: readonly InstalledTranslationInfo[] = [
  { id: 'KJV', name: 'King James Version' },
  { id: 'NIV', name: 'New International Version' },
  { id: 'ASV', name: 'American Standard Version' },
  { id: 'AMP', name: 'Amplified Bible' }
]

/**
 * Curated shadow-mode evaluation corpus covering all 7 required categories:
 * positive, negative, quoted, negated, corrected, commentary, and compound.
 */
export const VOICE_DIRECTIVE_CORPUS: readonly VoiceDirectiveExample[] = [
  // Positive explicit cues
  {
    id: 'pos-next-verse',
    category: 'positive',
    utterance: 'Next verse',
    elapsedMs: 0,
    isScriptureLive: true,
    liveScriptureRef: 'John 3:16',
    expected: { type: 'next_verse' }
  },
  {
    id: 'pos-jump-verse',
    category: 'positive',
    utterance: 'Go to verse 18',
    elapsedMs: 5_000,
    isScriptureLive: true,
    liveScriptureRef: 'John 3:16',
    expected: { type: 'jump_to_verse', verse: 18 }
  },
  {
    id: 'pos-prev-scripture',
    category: 'positive',
    utterance: 'Go back to the previous scripture',
    elapsedMs: 10_000,
    isScriptureLive: true,
    liveScriptureRef: 'John 3:18',
    historyRefs: ['Romans 8:1'],
    expected: { type: 'prev_scripture' }
  },
  {
    id: 'pos-switch-translation',
    category: 'positive',
    utterance: 'Show that in the NIV',
    elapsedMs: 15_000,
    isScriptureLive: true,
    liveScriptureRef: 'Romans 8:1',
    installedTranslations: DEFAULT_BENCHMARK_TRANSLATIONS,
    expected: { type: 'switch_translation', translation: 'NIV' }
  },
  {
    id: 'pos-next-chapter',
    category: 'positive',
    utterance: 'Turn to the next chapter',
    elapsedMs: 20_000,
    isScriptureLive: true,
    liveScriptureRef: 'Romans 8:1',
    expected: { type: 'next_chapter' }
  },
  {
    id: 'pos-jump-chapter',
    category: 'positive',
    utterance: 'Chapter 6',
    elapsedMs: 25_000,
    isScriptureLive: true,
    liveScriptureRef: 'Ephesians 5:1',
    expected: { type: 'jump_to_chapter', chapter: 6 }
  },
  // Negative / non-directive
  {
    id: 'neg-song-verse',
    category: 'negative',
    utterance: 'Let us sing the next verse of the song',
    elapsedMs: 30_000,
    isScriptureLive: true,
    liveScriptureRef: 'Psalm 23:1',
    expected: null
  },
  {
    id: 'neg-not-live',
    category: 'negative',
    utterance: 'Next verse',
    elapsedMs: 35_000,
    isScriptureLive: false,
    liveScriptureRef: null,
    expected: null
  },
  {
    id: 'neg-next-week',
    category: 'negative',
    utterance: 'We will keep going next week on this topic',
    elapsedMs: 40_000,
    isScriptureLive: true,
    liveScriptureRef: 'Psalm 23:1',
    expected: null
  },
  // Quoted speech (must abstain)
  {
    id: 'quoted-person',
    category: 'quoted',
    utterance: 'He leaned over and said go to the next verse right now',
    elapsedMs: 45_000,
    isScriptureLive: true,
    liveScriptureRef: 'Luke 15:11',
    expected: null
  },
  {
    id: 'quoted-scripture',
    category: 'quoted',
    utterance: 'The pastor always says show that in the NIV when studying Paul',
    elapsedMs: 50_000,
    isScriptureLive: true,
    liveScriptureRef: 'Romans 8:1',
    installedTranslations: DEFAULT_BENCHMARK_TRANSLATIONS,
    expected: null
  },
  // Negated directives (must abstain)
  {
    id: 'negated-dont-next',
    category: 'negated',
    utterance: "Don't go to the next verse yet",
    elapsedMs: 55_000,
    isScriptureLive: true,
    liveScriptureRef: 'Romans 8:28',
    expected: null
  },
  {
    id: 'negated-not-chapter',
    category: 'negated',
    utterance: 'Not chapter 7, stay right here',
    elapsedMs: 60_000,
    isScriptureLive: true,
    liveScriptureRef: 'Ephesians 6:10',
    expected: null
  },
  // Self-corrected directive
  {
    id: 'corrected-verse',
    category: 'corrected',
    utterance: 'Go to verse 12, sorry, verse 14',
    elapsedMs: 65_000,
    isScriptureLive: true,
    liveScriptureRef: 'Ephesians 6:10',
    expected: { type: 'jump_to_verse', verse: 14 }
  },
  // Commentary referencing past chapters/verses (must abstain)
  {
    id: 'commentary-prev-chapter',
    category: 'commentary',
    utterance: 'In the previous chapter Paul argued that faith comes before works',
    elapsedMs: 70_000,
    isScriptureLive: true,
    liveScriptureRef: 'Romans 5:1',
    expected: null
  },
  {
    id: 'commentary-verse-mention',
    category: 'commentary',
    utterance: 'That echoes what we saw in verse 3 before the break',
    elapsedMs: 75_000,
    isScriptureLive: true,
    liveScriptureRef: 'Romans 5:8',
    expected: null
  },
  // Compound directive (VRS-461 motivating example)
  {
    id: 'compound-verse-amp',
    category: 'compound',
    utterance: 'Take that again from verse 14 in the Amplified',
    elapsedMs: 80_000,
    isScriptureLive: true,
    liveScriptureRef: 'Ephesians 6:10',
    installedTranslations: DEFAULT_BENCHMARK_TRANSLATIONS,
    expected: { type: 'compound_verse_translation', verse: 14, translation: 'AMP' }
  },
  {
    id: 'compound-verse-niv',
    category: 'compound',
    utterance: 'Read verse 16 in the NIV',
    elapsedMs: 85_000,
    isScriptureLive: true,
    liveScriptureRef: 'John 3:14',
    installedTranslations: DEFAULT_BENCHMARK_TRANSLATIONS,
    expected: { type: 'compound_verse_translation', verse: 16, translation: 'NIV' }
  },
  // Uninstalled / unrecognized translation (must abstain cleanly without corrupting cooldown)
  {
    id: 'neg-unrecognized-translation',
    category: 'negative',
    utterance: 'Show that in the Klingon version',
    elapsedMs: 90_000,
    isScriptureLive: true,
    liveScriptureRef: 'John 3:16',
    installedTranslations: DEFAULT_BENCHMARK_TRANSLATIONS,
    expected: null
  }
]

// Intentionally paraphrased / held-out from VOICE_DIRECTIVE_CORPUS utterances to avoid string leakage.
const INTENT_EXAMPLES: ReadonlyArray<{ intent: ExpectedDirective['type']; phrases: string[] }> = [
  {
    intent: 'next_verse',
    phrases: ['advance to following verse', 'move ahead one verse', 'continue forward verse']
  },
  {
    intent: 'prev_verse',
    phrases: ['step back a verse', 'return to prior verse', 'one verse earlier']
  },
  {
    intent: 'prev_scripture',
    phrases: ['return to earlier passage', 'revisit last reading', 'show prior text']
  },
  { intent: 'next_chapter', phrases: ['advance a chapter', 'open following chapter'] },
  { intent: 'prev_chapter', phrases: ['back a chapter', 'earlier chapter please'] },
  { intent: 'jump_to_chapter', phrases: ['open chapter twelve', 'skip ahead chapter four'] },
  { intent: 'jump_to_verse', phrases: ['jump ahead verse nine', 'display verse twenty'] },
  {
    intent: 'switch_translation',
    phrases: ['change wording to esv', 'display using nlt', 'swap bible version to kjv']
  },
  {
    intent: 'compound_verse_translation',
    phrases: ['pull up verse nine using nlt', 'jump back to verse three in esv']
  }
]

function normalizeTokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 0)
  )
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let intersection = 0
  for (const tok of a) {
    if (b.has(tok)) intersection += 1
  }
  return intersection / (a.size + b.size - intersection)
}

const CACHED_EXAMPLE_VECTORS = INTENT_EXAMPLES.map((entry) => ({
  intent: entry.intent,
  vectors: entry.phrases.map(normalizeTokens)
}))

function toExpectedDirective(
  intent: VoiceNavigationIntent,
  installedTranslations: readonly InstalledTranslationInfo[]
): ExpectedDirective {
  switch (intent.type) {
    case 'jump_to_chapter':
      return { type: intent.type, chapter: intent.chapter }
    case 'jump_to_verse':
      return { type: intent.type, verse: intent.verse }
    case 'switch_translation': {
      const match = matchInstalledTranslation(intent.targetTranslationQuery, installedTranslations)
      return {
        type: intent.type,
        translation:
          match.status === 'installed'
            ? match.canonicalCode.toUpperCase()
            : intent.targetTranslationQuery.toUpperCase()
      }
    }
    default:
      return { type: intent.type }
  }
}

/**
 * Baseline 1: existing explicit VRS-427 rule grammar (`detectVoiceNavigationCue`).
 */
export function createExplicitRulesClassifier(): ShadowModeClassifier {
  return {
    id: 'explicit-rules',
    description: 'VRS-427 deterministic explicit voice navigation grammar',
    classify(example) {
      const translations = example.installedTranslations ?? DEFAULT_BENCHMARK_TRANSLATIONS
      const detected = detectVoiceNavigationCue(example.utterance, {
        enabled: true,
        isScriptureLive: example.isScriptureLive,
        isEndpointOrFinal: true,
        installedTranslations: translations,
        nowMs: example.elapsedMs
      })
      if (!detected) {
        return { decision: 'abstain', intent: null, confidence: 0, reason: 'no_rule_match' }
      }
      return {
        decision: 'execute_shadow',
        intent: toExpectedDirective(detected.intent, translations),
        confidence: detected.tier === 'explicit' ? 0.98 : 0.78,
        reason: `rule:${detected.tier}`
      }
    }
  }
}

/**
 * Baseline 2: cached intent-example similarity proxy with thresholded suggest/abstain routing.
 */
export function createCachedExampleSimilarityClassifier(
  thresholds: ShadowClassifierThresholds = {}
): ShadowModeClassifier {
  const executeThreshold = thresholds.executeThreshold ?? 0.65
  const suggestThreshold = thresholds.suggestThreshold ?? 0.35
  return {
    id: 'cached-intent-examples',
    description: 'Cached intent-example token similarity proxy (thresholded)',
    classify(example) {
      if (!example.isScriptureLive) {
        return { decision: 'abstain', intent: null, confidence: 0, reason: 'scripture_not_live' }
      }
      const query = normalizeTokens(example.utterance)
      let bestIntent: ExpectedDirective['type'] | null = null
      let bestScore = 0
      for (const entry of CACHED_EXAMPLE_VECTORS) {
        for (const vec of entry.vectors) {
          const score = jaccardSimilarity(query, vec)
          if (score > bestScore) {
            bestScore = score
            bestIntent = entry.intent
          }
        }
      }
      if (!bestIntent || bestScore < suggestThreshold) {
        return {
          decision: 'abstain',
          intent: null,
          confidence: bestScore,
          reason: 'below_suggest_threshold'
        }
      }
      return {
        decision: bestScore >= executeThreshold ? 'execute_shadow' : 'suggest',
        intent: { type: bestIntent },
        confidence: bestScore,
        reason: bestScore >= executeThreshold ? 'similarity_high' : 'similarity_uncertain'
      }
    }
  }
}

function slotsMatch(expected: ExpectedDirective, predicted: ExpectedDirective | null): boolean {
  if (!predicted || expected.type !== predicted.type) return false
  if (expected.chapter !== undefined && expected.chapter !== predicted.chapter) return false
  if (expected.verse !== undefined && expected.verse !== predicted.verse) return false
  if (
    expected.translation !== undefined &&
    expected.translation.toUpperCase() !== predicted.translation?.toUpperCase()
  ) {
    return false
  }
  return true
}

function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))
  return sorted[idx]!
}

/**
 * Runs an isolated shadow-mode replay with ZERO presentation writes.
 * Preserves `VoiceNavigationCueGuard` duplicate/cooldown suppression for `execute_shadow` decisions.
 */
export function runVoiceDirectiveReplay(
  examples: readonly VoiceDirectiveExample[],
  classifier: ShadowModeClassifier,
  options?: { windowDurationHours?: number; useGuard?: boolean }
): ApproachBenchmarkReport {
  const guard = new VoiceNavigationCueGuard()
  const handledIds = new Set<string>()
  const handledOrder: string[] = []
  const maxTrackedUtterances = 64
  let lastTriggeredMs = -Infinity
  const useGuard = options?.useGuard ?? true
  const maxElapsedMs = examples.reduce((m, e) => Math.max(m, e.elapsedMs), 0)
  const simulatedHours = options?.windowDurationHours ?? Math.max(maxElapsedMs / 3_600_000, 1 / 60)

  const rssBefore = process.memoryUsage().rss
  const cpuBefore = process.cpuUsage()
  const outcomes: ReplayExampleOutcome[] = []
  const latencies: number[] = []
  let falseActivations = 0
  let misses = 0
  let intentCorrectCount = 0
  let slotCorrectCount = 0
  let suggestedCount = 0
  let suppressedCount = 0

  for (const example of examples) {
    const t0 = performance.now()
    const candidate = classifier.classify(example)
    const latencyMs = performance.now() - t0
    latencies.push(latencyMs)

    let suppressedByGuard = false
    let decision = candidate.decision
    let predicted = candidate.intent

    if (useGuard && decision === 'execute_shadow' && predicted) {
      const uid = example.utteranceId ?? example.id
      const accepted =
        classifier.id === 'explicit-rules'
          ? guard.evaluate(example.utterance, {
              enabled: true,
              isScriptureLive: example.isScriptureLive,
              isEndpointOrFinal: true,
              installedTranslations:
                example.installedTranslations ?? DEFAULT_BENCHMARK_TRANSLATIONS,
              utteranceId: uid,
              nowMs: example.elapsedMs
            }) !== null
          : !handledIds.has(uid) && example.elapsedMs - lastTriggeredMs >= VOICE_CUE_COOLDOWN_MS
      if (!accepted) {
        suppressedByGuard = true
        suppressedCount += 1
        decision = 'abstain'
        predicted = null
      } else {
        if (!handledIds.has(uid)) {
          handledIds.add(uid)
          handledOrder.push(uid)
          if (handledOrder.length > maxTrackedUtterances) {
            const evicted = handledOrder.shift()
            if (evicted) handledIds.delete(evicted)
          }
        }
        lastTriggeredMs = example.elapsedMs
      }
    }

    if (decision === 'suggest') suggestedCount += 1

    const executed = decision === 'execute_shadow'
    const falseActivation = example.expected === null && executed
    const miss = example.expected !== null && !executed
    const intentCorrect =
      example.expected === null ? !executed : executed && predicted?.type === example.expected.type
    const slotCorrect =
      example.expected === null ? !executed : executed && slotsMatch(example.expected, predicted)

    if (falseActivation) falseActivations += 1
    if (miss) misses += 1
    if (intentCorrect) intentCorrectCount += 1
    if (slotCorrect) slotCorrectCount += 1

    outcomes.push({
      id: example.id,
      category: example.category,
      expected: example.expected,
      predicted,
      decision,
      confidence: candidate.confidence,
      suppressedByGuard,
      intentCorrect,
      slotCorrect,
      falseActivation,
      miss,
      latencyMs,
      reason: candidate.reason
    })
  }

  const cpuDelta = process.cpuUsage(cpuBefore)
  const cpuTimeMs = (cpuDelta.user + cpuDelta.system) / 1000
  const rssDeltaBytes = Math.max(0, process.memoryUsage().rss - rssBefore)
  const total = examples.length || 1
  return {
    classifierId: classifier.id,
    description: classifier.description,
    totalExamples: examples.length,
    simulatedHours,
    falseActivations,
    falseActivationsPerHour: falseActivations / simulatedHours,
    misses,
    intentAccuracy: intentCorrectCount / total,
    slotAccuracy: slotCorrectCount / total,
    suggestedCount,
    suppressedCount,
    latencyP50Ms: percentile(latencies, 50),
    latencyP95Ms: percentile(latencies, 95),
    cpuTimeMs,
    rssDeltaBytes,
    outcomes
  }
}

/**
 * Compares a semantic-prefiltered approach against an unfiltered approach to expose misses
 * introduced by the pre-filter and false activations prevented by it.
 */
export function compareFilteredVsUnfiltered(
  unfiltered: ApproachBenchmarkReport,
  filtered: ApproachBenchmarkReport
): FilterComparisonSummary {
  const unfilteredById = new Map(unfiltered.outcomes.map((o) => [o.id, o]))
  const missesIntroducedByFilter: string[] = []
  const falseActivationsPreventedByFilter: string[] = []
  for (const out of filtered.outcomes) {
    const base = unfilteredById.get(out.id)
    if (!base) continue
    if (!base.miss && out.miss) missesIntroducedByFilter.push(out.id)
    if (base.falseActivation && !out.falseActivation) {
      falseActivationsPreventedByFilter.push(out.id)
    }
  }
  return {
    unfilteredClassifierId: unfiltered.classifierId,
    filteredClassifierId: filtered.classifierId,
    missesIntroducedByFilter,
    falseActivationsPreventedByFilter
  }
}
