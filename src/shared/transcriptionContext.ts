/** Provider-independent transcription biasing (VRS-140). Not retrieval query context. */

export type TranscriptionModeId = 'scripture' | 'song' | 'sermon' | 'general'

export interface TranscriptionContextLayers {
  /** Global vocabulary (e.g. book display names when scripture mode is active). */
  readonly global?: readonly string[]
  /** Session / service-plan titles and recurring terms. */
  readonly session?: readonly string[]
  /** Active operator mode. */
  readonly mode?: TranscriptionModeId
  /** Current item title, book, or song. */
  readonly current?: readonly string[]
  /** Recent committed transcript tokens. */
  readonly recent?: readonly string[]
  /** Persistent user-defined custom hotwords (non-evictable; suppressed in song mode, VRS-346). */
  readonly customVocabulary?: readonly string[]
  readonly language?: string
}

/** Merged payload backends may consume (prompt / vocabulary / previous text). */
export interface TranscriptionContext {
  readonly mode?: TranscriptionModeId
  readonly language?: string
  readonly prompt?: string
  readonly vocabulary?: readonly string[]
  readonly phrases?: readonly string[]
  /** Persistent custom vocabulary kept outside the dynamic 120-token eviction cap (VRS-346). */
  readonly customVocabulary?: readonly string[]
  readonly previousTranscript?: string
}

export interface BuildTranscriptionContextOptions {
  /** Book display names from VRS-111; included only when mode is scripture. */
  readonly bookDisplayNames?: readonly string[]
  readonly maxVocabulary?: number
  readonly maxRecentTokens?: number
}

const MODE_LABELS: Record<TranscriptionModeId, string> = {
  scripture: 'Bible scripture',
  song: 'song lyrics',
  sermon: 'sermon',
  general: 'spoken word'
}

const DEFAULT_MAX_VOCABULARY = 120
const DEFAULT_MAX_RECENT = 40

function uniqueLastWins(terms: readonly string[]): string[] {
  const lastIndex = new Map<string, number>()
  const normalized: string[] = []
  for (const raw of terms) {
    const term = raw.trim().replace(/\s+/g, ' ')
    if (!term) continue
    lastIndex.set(term.toLowerCase(), normalized.length)
    normalized.push(term)
  }
  const used = new Set<string>()
  const out: string[] = []
  for (let i = normalized.length - 1; i >= 0; i--) {
    const term = normalized[i]
    const key = term.toLowerCase()
    if (lastIndex.get(key) !== i || used.has(key)) continue
    used.add(key)
    out.push(term)
  }
  return out.reverse()
}

/**
 * Merge layers into a backend-agnostic context.
 * Precedence (later wins for de-dupe order / prompt emphasis): global → session → mode → current → recent.
 */
export function buildTranscriptionContext(
  layers: TranscriptionContextLayers,
  options: BuildTranscriptionContextOptions = {}
): TranscriptionContext {
  const maxVocabulary = options.maxVocabulary ?? DEFAULT_MAX_VOCABULARY
  const maxRecent = options.maxRecentTokens ?? DEFAULT_MAX_RECENT
  const mode = layers.mode ?? 'general'
  const global =
    mode === 'scripture'
      ? uniqueLastWins([...(options.bookDisplayNames ?? []), ...(layers.global ?? [])])
      : uniqueLastWins(layers.global ?? [])
  const session = uniqueLastWins(layers.session ?? [])
  const current = uniqueLastWins(layers.current ?? [])
  const recent = uniqueLastWins(layers.recent ?? []).slice(-maxRecent)
  const modeLabel = MODE_LABELS[mode]
  // Suppress church/sermon custom vocabulary during live song/worship mode (VRS-346 / BLW finding).
  const customVocabulary = mode === 'song' ? [] : uniqueLastWins(layers.customVocabulary ?? [])

  const merged = uniqueLastWins([...global, ...session, modeLabel, ...current, ...recent])
  const vocabulary =
    merged.length > maxVocabulary ? merged.slice(merged.length - maxVocabulary) : merged

  const previousTranscript = recent.join(' ')
  const promptParts = [modeLabel, ...current, ...session.slice(0, 8), previousTranscript]
    .map((part) => part.trim())
    .filter(Boolean)
  const prompt = promptParts.join('. ').slice(0, 800) || undefined

  return {
    mode,
    language: layers.language ?? 'en',
    prompt,
    vocabulary: vocabulary.length > 0 ? vocabulary : undefined,
    phrases: vocabulary.length > 0 ? vocabulary : undefined,
    ...(customVocabulary.length > 0 ? { customVocabulary } : {}),
    previousTranscript: previousTranscript || undefined
  }
}

export function emptyTranscriptionContextLayers(): TranscriptionContextLayers {
  return { mode: 'general', language: 'en' }
}

/** Last whitespace-separated tokens from committed transcript text. */
export function recentTokensFromCommitted(
  committedText: string,
  max = DEFAULT_MAX_RECENT
): string[] {
  const tokens = committedText
    .trim()
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean)
  return tokens.slice(-max)
}

export function modeFromProjectItemType(
  type: 'song' | 'scripture' | 'presentation' | 'media' | 'other' | undefined
): TranscriptionModeId {
  if (type === 'scripture') return 'scripture'
  if (type === 'song') return 'song'
  if (type === 'presentation' || type === 'media') return 'sermon'
  return 'general'
}
