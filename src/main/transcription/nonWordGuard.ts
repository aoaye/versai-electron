/**
 * Fast (< 1 ms) non-word / impossible-BPE-fusion guard for committed display text.
 * Preserves numbers, valid English words, inflections, hyphenated compounds
 * (e.g. `word-for-word`), Bible book names, and active context terms;
 * only repairs explicit impossible BPE/ASR non-words and multi-hyphen BPE splits
 * whose joined form is a known lexicon or allowlist word.
 */

const KNOWN_JOINED_WORDS = new Set([
  'amen',
  'bible',
  'chapter',
  'church',
  'confidence',
  'context',
  'fellowship',
  'forever',
  'forgiveness',
  'gospel',
  'holiday',
  'immediately',
  'ministry',
  'occasional',
  'pastor',
  'prayer',
  'presentation',
  'punctuation',
  'righteousness',
  'salvation',
  'scripture',
  'sermon',
  'suggestion',
  'suggestions',
  'transcript',
  'transcription',
  'understanding',
  'worship'
])

const HYPHEN_CONNECTORS = new Set([
  'a',
  'and',
  'at',
  'by',
  'for',
  'in',
  'of',
  'on',
  'or',
  'the',
  'to'
])

const KNOWN_PHRASE_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bo-case-shun-al\b/gi, 'occasional'],
  [/\bscritpure\b/gi, 'scripture'],
  [/\btruscruit\b/gi, 'transcript'],
  [/\bchancutra\b/gi, 'transcription'],
  [/\btrust gripts\b/gi, 'transcript']
]

function preserveCase(source: string, replacement: string): string {
  if (source === source.toUpperCase()) return replacement.toUpperCase()
  if (source[0] && source[0] === source[0].toUpperCase()) {
    return replacement[0]!.toUpperCase() + replacement.slice(1)
  }
  return replacement
}

const NON_SPEECH_TAG_PATTERNS: ReadonlyArray<RegExp> = [
  /\([^)]*\)?/g,
  /\[[^\]]*\]?/g,
  /\*[^*]*\*?/g,
  /[♪♫]+/g,
  /\bblank\s*audio\b/gi,
  /[()[\]]/g
]

/**
 * Strips closed and unclosed non-speech sound tags (`(blank audio)`, `(buzzing)`,
 * `(birds chirping)`, `[MUSIC]`, `*music*`, `♪`, truncated `(BLA`, or orphan `(` / `)`).
 */
export function stripNonSpeechTags(text: string): string {
  if (!text) return ''
  let cleaned = text
  for (const pattern of NON_SPEECH_TAG_PATTERNS) {
    cleaned = cleaned.replace(pattern, ' ')
  }
  return cleaned.replace(/\s+/g, ' ').trim()
}

/**
 * Repairs explicit impossible ASR/BPE non-words (`truscruit`, `chancutra`,
 * `o-case-shun-al`, `scritpure`) and multi-hyphenated BPE syllable splits whose
 * joined form is in the known lexicon or active allowlist, while leaving valid
 * English words, inflections, and legitimate hyphenated compounds untouched.
 */
export function cleanDisplayTranscriptWords(
  text: string,
  allowlist: ReadonlySet<string> = new Set()
): string {
  const stripped = stripNonSpeechTags(text)
  if (!stripped) return ''

  let cleaned = stripped
  for (const [pattern, replacement] of KNOWN_PHRASE_REPLACEMENTS) {
    cleaned = cleaned.replace(pattern, (match) => preserveCase(match, replacement))
  }

  // Collapse multi-hyphenated BPE syllable splits (3+ segments, e.g. "ha-bak-kuk")
  // only when the joined token is a known word or allowlisted term, and never
  // alter legitimate hyphenated compounds like "word-for-word" or "face-to-face".
  return cleaned.replace(/\b([a-zA-Z]+(?:-[a-zA-Z]+){2,})\b/g, (token) => {
    const segments = token.toLowerCase().split('-')
    if (segments.slice(1, -1).some((seg) => HYPHEN_CONNECTORS.has(seg))) {
      return token
    }
    const joined = segments.join('')
    if (KNOWN_JOINED_WORDS.has(joined) || allowlist.has(joined)) {
      return preserveCase(token, joined)
    }
    return token
  })
}
