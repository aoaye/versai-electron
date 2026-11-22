/**
 * English spoken-number helpers for VRS-130 reference parsing.
 * Other languages → VRS-149.
 */

const ONES: Record<string, number> = {
  zero: 0,
  oh: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9
}

const TEENS: Record<string, number> = {
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19
}

const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90
}

const ORDINALS: Record<string, number> = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
  eleventh: 11,
  twelfth: 12,
  thirteenth: 13,
  fourteenth: 14,
  fifteenth: 15,
  sixteenth: 16,
  seventeenth: 17,
  eighteenth: 18,
  nineteenth: 19,
  twentieth: 20,
  thirtieth: 30,
  fortieth: 40,
  fiftieth: 50,
  sixtieth: 60,
  seventieth: 70,
  eightieth: 80,
  ninetieth: 90
}

const CHAPTER_WORDS = new Set(['chapter', 'chapters', 'ch'])
const VERSE_WORDS = new Set(['verse', 'verses', 'v', 'vs'])
const RANGE_WORDS = new Set(['through', 'thru', 'to', 'unto', 'until'])
const FROM_WORDS = new Set(['from'])

export type SpokenTokenKind = 'number' | 'chapter' | 'verse' | 'range' | 'from' | 'punct' | 'other'

export interface SpokenToken {
  kind: SpokenTokenKind
  raw: string
  value?: number
}

function stripOrdinalSuffix(word: string): string {
  return word.replace(/(st|nd|rd|th)$/u, '')
}

function lookupSimpleNumber(word: string): number | null {
  const lower = word.toLowerCase()
  if (ONES[lower] != null) return ONES[lower]
  if (TEENS[lower] != null) return TEENS[lower]
  if (TENS[lower] != null) return TENS[lower]
  if (ORDINALS[lower] != null) return ORDINALS[lower]
  if (/^\d+$/.test(lower)) {
    const n = Number(lower)
    return Number.isFinite(n) ? n : null
  }
  const stripped = stripOrdinalSuffix(lower)
  if (stripped !== lower && /^\d+$/.test(stripped)) {
    const n = Number(stripped)
    return Number.isFinite(n) ? n : null
  }
  return null
}

/** Parse one English number from `words` starting at `index`. Returns consumed word count. */
export function parseEnglishNumberAt(
  words: readonly string[],
  index: number
): { value: number; consumed: number } | null {
  if (index >= words.length) return null
  const first = words[index].toLowerCase()

  if (first === 'hundred') return null

  const hyphen = first.split('-')
  if (hyphen.length === 2) {
    const tens = TENS[hyphen[0]] ?? ORDINALS[hyphen[0]]
    const ones = ONES[hyphen[1]] ?? ORDINALS[hyphen[1]] ?? lookupSimpleNumber(hyphen[1])
    if (tens != null && ones != null && ones < 10) {
      return { value: tens + ones, consumed: 1 }
    }
  }

  if (first === 'a' && words[index + 1]?.toLowerCase() === 'hundred') {
    const after = parseEnglishNumberAt(words, index + 2)
    if (after) return { value: 100 + after.value, consumed: 2 + after.consumed }
    return { value: 100, consumed: 2 }
  }

  const simple = lookupSimpleNumber(first)
  if (simple == null) return null

  let consumed = 1
  let value = simple

  const next = words[index + consumed]?.toLowerCase()
  if (next === 'hundred') {
    value = simple * 100
    consumed += 1
    const rest = parseEnglishNumberAt(words, index + consumed)
    if (rest && rest.value < 100) {
      value += rest.value
      consumed += rest.consumed
    }
    return { value, consumed }
  }

  const onesFollow = next ? (ONES[next] ?? ORDINALS[next]) : null
  if (TENS[first] != null && onesFollow != null && onesFollow < 10) {
    return { value: value + onesFollow, consumed: 2 }
  }

  return { value, consumed }
}

export function classifySpokenWord(word: string): SpokenTokenKind | 'number-word' {
  const lower = word.toLowerCase()
  if (CHAPTER_WORDS.has(lower)) return 'chapter'
  if (VERSE_WORDS.has(lower)) return 'verse'
  if (RANGE_WORDS.has(lower)) return 'range'
  if (FROM_WORDS.has(lower)) return 'from'
  if (/^[:;,.\-–—?!]$/.test(word)) return 'punct'
  return 'number-word'
}

export function tokenizeSpokenReference(input: string): SpokenToken[] {
  const rawTokens = input
    .trim()
    .replace(/[–—]/g, '-')
    .replace(/(\d)\s*-\s*(\d)/g, '$1 - $2')
    .split(/(\s+|[:;,?!]|\.(?=\s|$))/g)
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !/^\s+$/.test(part))

  const tokens: SpokenToken[] = []
  let i = 0
  while (i < rawTokens.length) {
    const word = rawTokens[i]
    const kind = classifySpokenWord(word)
    if (kind !== 'number-word') {
      tokens.push({ kind: kind === 'punct' ? 'punct' : kind, raw: word })
      i += 1
      continue
    }
    const parsed = parseEnglishNumberAt(rawTokens, i)
    if (parsed) {
      tokens.push({ kind: 'number', raw: word, value: parsed.value })
      i += parsed.consumed
      continue
    }
    tokens.push({ kind: 'other', raw: word })
    i += 1
  }
  return tokens
}
