import { parseEnglishNumberAt } from '../spokenNumbers'
import { matchInstalledTranslation, type InstalledTranslationInfo } from './translationMentions'

export type VoiceNavigationIntent =
  | { readonly type: 'next_verse' }
  | { readonly type: 'prev_verse' }
  | { readonly type: 'go_back' }
  | { readonly type: 'prev_scripture' }
  | { readonly type: 'prev_chapter' }
  | { readonly type: 'next_chapter' }
  | { readonly type: 'jump_to_chapter'; readonly chapter: number }
  | { readonly type: 'jump_to_verse'; readonly verse: number }
  | { readonly type: 'chapter_start' }
  | { readonly type: 'chapter_end' }
  | { readonly type: 'prev_chapter_start' }
  | { readonly type: 'prev_chapter_end' }
  | { readonly type: 'switch_translation'; readonly targetTranslationQuery: string }
  | { readonly type: 'prev_translation' }

export interface VoiceCueContext {
  readonly enabled: boolean
  readonly isScriptureLive: boolean
  readonly precedingSpeechGapMs?: number
  /** True when VRS-347 tracker recently matched reading/tail of the live verse. */
  readonly recentlyReadLiveVerse?: boolean
  readonly utteranceId?: string
  /** True for Pass-1 endpoints or finals (used to prevent partial number truncation). */
  readonly isEndpointOrFinal?: boolean
  /** Installed Bibles used to validate `switch_translation` queries without false cooldowns. */
  readonly installedTranslations?: readonly InstalledTranslationInfo[]
  readonly nowMs: number
}

export interface VoiceCueDetectionResult {
  readonly intent: VoiceNavigationIntent
  readonly tier: 'explicit' | 'pause_gated'
  readonly matchedPhrase: string
  readonly label: string
}

export const VOICE_CUE_MIN_GAP_MS = 600
export const VOICE_CUE_COOLDOWN_MS = 1200
const MAX_VERSE_NUMBER = 176 // Psalm 119

const FILLER_PREFIX_RE =
  /^(?:(?:ok(?:ay)?|alright|all right|now|so|and|please|let'?s|let us|well|um|uh)\s+)+/i
const TRAILING_PUNCT_RE = /[.,!?;:'"’”)\]]+$/g
const CLAUSE_SPLIT_RE = /[.!?;]+/

const NEGATIVE_TRAILING_RE =
  /\b(?:next\s+verse|previous\s+verse|last\s+verse|first\s+verse|go\s+back|move\s+on|keep\s+going)\s+(?:of\s+the\s+(?:song|hymn|chorus)|week|sunday|month|year|time|to\s+(?:your|the\s+(?!(?:previous|prior|last)\s+(?:passage|scripture|chapter|version|translation)\b)|school|work|church|bed|home|egypt|israel|point)|in\s+|on\s+|with\s+|and\s+|that\s+|which\s+|we\s+|they\s+|he\s+|she\s+|i\s+)/i

const EXPLICIT_BOOK_OR_CHAPTER_BEFORE_VERSE_RE =
  /\b(?:chapter\s+\d+|\d+\s*(?::|chapter)|(?:genesis|exodus|leviticus|numbers|deuteronomy|joshua|judges|ruth|samuel|kings|chronicles|ezra|nehemiah|esther|job|psalms?|proverbs|ecclesiastes|solomon|isaiah|jeremiah|lamentations|ezekiel|daniel|hosea|joel|amos|obadiah|jonah|micah|nahum|habakkuk|zephaniah|haggai|zechariah|malachi|matthew|mark|luke|john|acts|romans|corinthians|galatians|ephesians|philippians|colossians|thessalonians|timothy|titus|philemon|hebrews|james|peter|jude|revelations?)\s+\d+)\s*$/i

const MAX_EXPLICIT_WORDS = 10
const MAX_SHORT_CUE_WORDS = 4

function normalizeClause(raw: string): string {
  return raw
    .replace(/\u2018|\u2019/g, "'")
    .replace(/[\u2013\u2014-]/g, ' ')
    .replace(TRAILING_PUNCT_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function stripFillers(text: string): string {
  return text.replace(FILLER_PREFIX_RE, '').trim()
}

function parseVerseNumberAfterKeyword(normalized: string, keywordEndIndex: number): number | null {
  const after = normalized.slice(keywordEndIndex).trim()
  if (!after) return null
  const tokens = after.split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return null
  const parsed = parseEnglishNumberAt(tokens, 0)
  if (!parsed) return null
  // Reject trailing non-filler preaching words after the verse number.
  const trailing = tokens.slice(parsed.consumed)
  if (trailing.length > 0) return null
  if (!Number.isInteger(parsed.value) || parsed.value <= 0 || parsed.value > MAX_VERSE_NUMBER) {
    return null
  }
  return parsed.value
}

function wordCount(text: string): number {
  return text ? text.split(/\s+/).filter(Boolean).length : 0
}

/**
 * Pure, stateless voice navigation cue detector (VRS-348).
 * Strictly gated on `enabled && isScriptureLive` plus negative-context preaching filters.
 */
export function detectVoiceNavigationCue(
  rawText: string,
  context: VoiceCueContext
): VoiceCueDetectionResult | null {
  if (!context.enabled || !context.isScriptureLive || !rawText || !rawText.trim()) {
    return null
  }

  // Evaluate the final clause (supports standalone utterances and trailing directives).
  const clauses = rawText.split(CLAUSE_SPLIT_RE).map(normalizeClause).filter(Boolean)
  const lastClause = clauses[clauses.length - 1] ?? ''
  if (!lastClause || NEGATIVE_TRAILING_RE.test(lastClause)) return null
  const core = stripFillers(lastClause).toLowerCase()
  if (!core) return null

  // Wait for disambiguation before the guard consumes the utterance.
  if (
    context.isEndpointOrFinal === false &&
    /^(?:go back|next|.*(?:scripture|translation|version|chapter))$/.test(core)
  )
    return null
  const totalWords = wordCount(core)

  // --- Tier 1: Explicit multi-word cues ---
  if (totalWords <= MAX_EXPLICIT_WORDS) {
    if (/^(?:(?:go back|back|return|go) to )?(?:the )?(?:previous|prior) scripture$/.test(core)) {
      return {
        intent: { type: 'prev_scripture' },
        tier: 'explicit',
        matchedPhrase: core,
        label: 'Previous scripture'
      }
    }
    const chapterCue =
      /^(?:(?:go|turn|jump|skip|move|go back) to |read |show )?(?:the )?(?:(next|previous|prior) chapter|chapter (.+))$/.exec(
        core
      )
    if (chapterCue) {
      if (context.isEndpointOrFinal === false) return null
      if (chapterCue[1]) {
        const next = chapterCue[1] === 'next'
        return {
          intent: { type: next ? 'next_chapter' : 'prev_chapter' },
          tier: 'explicit',
          matchedPhrase: core,
          label: next ? 'Next chapter' : 'Previous chapter'
        }
      }
      const chapter = parseVerseNumberAfterKeyword(chapterCue[2]!, 0)
      if (!chapter || chapter > 150) return null
      return {
        intent: { type: 'jump_to_chapter', chapter },
        tier: 'explicit',
        matchedPhrase: core,
        label: `Chapter ${chapter}`
      }
    }
    // 1. Translation switching cues (check before go_back so "go back to the previous version" matches here).
    if (
      /^(?:(?:go\s+back|back|return|switch(?:\s+back)?)\s+to\s+)?(?:the\s+)?(?:previous|prior|last)\s+(?:version|translation)$/.test(
        core
      )
    ) {
      return {
        intent: { type: 'prev_translation' },
        tier: 'explicit',
        matchedPhrase: core,
        label: 'Previous translation'
      }
    }
    const switchTranslationMatch =
      /^(?:(?:have|see|show|read|open|view|put|display)\s+(?:that|this|it)\s+in|(?:switch|change|go)\s+(?:that\s+|this\s+|it\s+)?to|(?:read|show|open)\s+in)\s+(?:the\s+)?(.+)$/.exec(
        core
      )
    if (switchTranslationMatch) {
      const targetQuery = switchTranslationMatch[1]!.trim()
      if (targetQuery && wordCount(targetQuery) <= 5) {
        // Gate on endpoint/final so partials like "see that in the new" wait for "new international version".
        const match = matchInstalledTranslation(targetQuery, context.installedTranslations ?? [])
        if (match.status !== 'unrecognized') {
          if (context.isEndpointOrFinal === false) {
            return null
          }
          const displayLabel =
            match.status === 'installed' ? match.canonicalCode : match.requestedName
          return {
            intent: { type: 'switch_translation', targetTranslationQuery: targetQuery },
            tier: 'explicit',
            matchedPhrase: core,
            label: displayLabel
          }
        }
      }
    }

    // 2. Previous chapter boundary cues (check before generic chapter boundary / last verse).
    if (
      /^(?:go\s+to\s+|look\s+at\s+|read\s+|turn\s+to\s+|show\s+)?(?:the\s+)?(?:first\s+verse|beginning|start|top)\s+of\s+the\s+(?:previous|prior)\s+chapter$/.test(
        core
      )
    ) {
      return {
        intent: { type: 'prev_chapter_start' },
        tier: 'explicit',
        matchedPhrase: core,
        label: 'Previous chapter start'
      }
    }
    if (
      /^(?:go\s+to\s+|look\s+at\s+|read\s+|turn\s+to\s+|show\s+)?(?:the\s+)?(?:last\s+verse|end|bottom|final\s+verse)\s+of\s+the\s+(?:previous|prior)\s+chapter$/.test(
        core
      )
    ) {
      return {
        intent: { type: 'prev_chapter_end' },
        tier: 'explicit',
        matchedPhrase: core,
        label: 'Previous chapter end'
      }
    }

    // 2. Current chapter boundary cues.
    if (
      /^(?:go\s+to\s+|look\s+at\s+|read\s+|turn\s+to\s+|show\s+)?(?:the\s+)?(?:(?:beginning|start|top)\s+of\s+the\s+chapter|(?:first|very\s+first)\s+verse(?:\s+of\s+the\s+chapter)?)$/.test(
        core
      )
    ) {
      return {
        intent: { type: 'chapter_start' },
        tier: 'explicit',
        matchedPhrase: core,
        label: 'Start of chapter'
      }
    }
    if (
      /^(?:go\s+to\s+|look\s+at\s+|read\s+|turn\s+to\s+|show\s+)?(?:the\s+)?(?:(?:end|bottom)\s+of\s+the\s+chapter|(?:last|final)\s+verse\s+of\s+the\s+chapter|final\s+verse)$/.test(
        core
      )
    ) {
      return {
        intent: { type: 'chapter_end' },
        tier: 'explicit',
        matchedPhrase: core,
        label: 'End of chapter'
      }
    }

    // 3. Relative same-chapter verse jump: "jump to verse 14", "look at verse fourteen", "verse 2".
    const jumpMatch =
      /^(?:(?:jump|go|skip|drop|look|read|turn|move)(?:\s+(?:down|up|back|ahead))?\s+(?:to|at)\s+)?verse\s+/.exec(
        core
      )
    if (jumpMatch) {
      // Do not hijack full scripture references like "John 3 verse 16" or "Romans 8 verse 1".
      const prefixBeforeVerse = lastClause.slice(0, lastClause.toLowerCase().indexOf('verse'))
      const hasStandaloneDirective = /^(?:jump|go|skip|drop|look|read|turn|move)\b/i.test(core)
      if (!EXPLICIT_BOOK_OR_CHAPTER_BEFORE_VERSE_RE.test(prefixBeforeVerse)) {
        if (hasStandaloneDirective || totalWords <= 4) {
          const verse = parseVerseNumberAfterKeyword(core, jumpMatch[0].length)
          if (verse !== null) {
            // Gate jump_to_verse on endpoint/final so "twenty" doesn't fire before "twenty-three".
            if (context.isEndpointOrFinal === false) {
              return null
            }
            return {
              intent: { type: 'jump_to_verse', verse },
              tier: 'explicit',
              matchedPhrase: core,
              label: `Verse ${verse}`
            }
          }
        }
      }
    }

    // 4. Relative next/prev verse and passage back cues.
    if (
      /^(?:go\s+to\s+|read\s+|move\s+to\s+|advance\s+to\s+|show\s+)?(?:the\s+)?next\s+verse$/.test(
        core
      )
    ) {
      return {
        intent: { type: 'next_verse' },
        tier: 'explicit',
        matchedPhrase: core,
        label: 'Next verse'
      }
    }
    if (
      /^(?:go\s+to\s+|back\s+to\s+|read\s+|move\s+to\s+|show\s+)?(?:the\s+)?(?:previous|prior|last)\s+verse$/.test(
        core
      )
    ) {
      return {
        intent: { type: 'prev_verse' },
        tier: 'explicit',
        matchedPhrase: core,
        label: 'Previous verse'
      }
    }
    if (
      /^(?:go\s+back|back\s+to\s+(?:the\s+)?previous\s+passage|(?:go\s+back|return)\s+to\s+(?:the\s+)?previous\s+passage)$/.test(
        core
      )
    ) {
      return {
        intent: { type: 'go_back' },
        tier: 'explicit',
        matchedPhrase: core,
        label: 'Go back'
      }
    }
  }

  // --- Tier 2: Pause / reading-gated short cues ---
  if (totalWords <= MAX_SHORT_CUE_WORDS) {
    const gapOk =
      context.precedingSpeechGapMs !== undefined &&
      context.precedingSpeechGapMs >= VOICE_CUE_MIN_GAP_MS
    const gated = gapOk || context.recentlyReadLiveVerse === true
    if (gated && /^(?:next|move\s+on|keep\s+going)$/.test(core)) {
      return {
        intent: { type: 'next_verse' },
        tier: 'pause_gated',
        matchedPhrase: core,
        label: 'Next verse'
      }
    }
  }

  return null
}

/**
 * Stateful per-utterance deduplication and cooldown guard for streaming
 * Pass-1 partial -> Pass-1 endpoint -> Pass-2 final delivery (VRS-348).
 */
export class VoiceNavigationCueGuard {
  private readonly cooldownMs: number
  private readonly maxTrackedUtterances: number
  private readonly handledUtterances = new Set<string>()
  private readonly utteranceOrder: string[] = []
  private lastTriggeredAtMs = -Infinity

  constructor(options?: { cooldownMs?: number; maxTrackedUtterances?: number }) {
    this.cooldownMs = options?.cooldownMs ?? VOICE_CUE_COOLDOWN_MS
    this.maxTrackedUtterances = options?.maxTrackedUtterances ?? 64
  }

  evaluate(rawText: string, context: VoiceCueContext): VoiceCueDetectionResult | null {
    if (context.utteranceId && this.handledUtterances.has(context.utteranceId)) {
      return null
    }
    if (context.nowMs - this.lastTriggeredAtMs < this.cooldownMs) {
      return null
    }
    const detected = detectVoiceNavigationCue(rawText, context)
    if (!detected) return null

    this.lastTriggeredAtMs = context.nowMs
    this.discard(context.utteranceId)
    return detected
  }

  /** A later ASR revision must not replay a command blocked by the operator. */
  discard(id?: string): void {
    if (!id || this.handledUtterances.has(id)) return
    this.handledUtterances.add(id)
    this.utteranceOrder.push(id)
    if (this.utteranceOrder.length > this.maxTrackedUtterances) {
      const evicted = this.utteranceOrder.shift()
      if (evicted) this.handledUtterances.delete(evicted)
    }
  }

  reset(): void {
    this.handledUtterances.clear()
    this.utteranceOrder.length = 0
    this.lastTriggeredAtMs = -Infinity
  }
}
