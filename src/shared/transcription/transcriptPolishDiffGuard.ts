const CANONICAL_BIBLE_BOOKS = [
  'genesis',
  'exodus',
  'leviticus',
  'numbers',
  'deuteronomy',
  'joshua',
  'judges',
  'ruth',
  'samuel',
  'kings',
  'chronicles',
  'ezra',
  'nehemiah',
  'esther',
  'job',
  'psalm',
  'psalms',
  'proverbs',
  'ecclesiastes',
  'isaiah',
  'jeremiah',
  'lamentations',
  'ezekiel',
  'daniel',
  'hosea',
  'joel',
  'amos',
  'obadiah',
  'jonah',
  'micah',
  'nahum',
  'habakkuk',
  'zephaniah',
  'haggai',
  'zechariah',
  'malachi',
  'matthew',
  'mark',
  'luke',
  'john',
  'acts',
  'romans',
  'corinthians',
  'galatians',
  'ephesians',
  'philippians',
  'colossians',
  'thessalonians',
  'timothy',
  'titus',
  'philemon',
  'hebrews',
  'james',
  'peter',
  'jude',
  'revelation'
] as const

const CANONICAL_BOOK_SET = new Set<string>(CANONICAL_BIBLE_BOOKS)

const NUMBER_WORDS = new Set([
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
  'hundred',
  'first',
  'second',
  'third'
])

const LEFTOVER_PAREN_FRAGMENT_RE = /\([^)]*\)?|\[[^\]]*\]?/g

export interface DisplayPolishDiffResult {
  ok: boolean
  errors: string[]
}

function stripParentheticalFragments(text: string): string {
  return text.replace(LEFTOVER_PAREN_FRAGMENT_RE, ' ').replace(/\s+/g, ' ').trim()
}

function normalizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9'\s-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^['-]+|['-]+$/g, ''))
    .filter(Boolean)
}

function extractNumbers(words: readonly string[], rawText: string): string[] {
  const digits = rawText.match(/\d+/g) ?? []
  const wordNums = words.filter((w) => NUMBER_WORDS.has(w))
  return [...digits, ...wordNums]
}

function normalizeBookToken(word: string): string {
  return word === 'psalms' ? 'psalm' : word
}

export function levenshteinDistance<T>(a: readonly T[], b: readonly T[]): number {
  const m = a.length
  const n = b.length
  if (m === 0) return n
  if (n === 0) return m
  let prev = new Array<number>(n + 1)
  let curr = new Array<number>(n + 1)
  for (let j = 0; j <= n; j++) prev[j] = j
  for (let i = 1; i <= m; i++) {
    curr[0] = i
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
    }
    const tmp = prev
    prev = curr
    curr = tmp
  }
  return prev[n]
}

function charDistance(a: string, b: string): number {
  return levenshteinDistance(Array.from(a), Array.from(b))
}

/**
 * Strict diff guard for display-only SLM transcript polish (AI-14).
 * Rejects any output that alters numbers, scripture books/references, or more than a small
 * fraction of words/characters.
 */
export function validateDisplayPolishDiff(
  rawText: string,
  candidateText: string
): DisplayPolishDiffResult {
  const errors: string[] = []
  const trimmedRaw = rawText.trim()
  const trimmedCandidate = candidateText.trim()

  if (!trimmedRaw || !trimmedCandidate) {
    return { ok: false, errors: ['Empty raw or candidate text'] }
  }

  if (/[([\])]/.test(trimmedCandidate)) {
    errors.push('Candidate contains parenthetical or bracketed non-speech fragments')
  }

  const cleanedRaw = stripParentheticalFragments(trimmedRaw)
  const rawWords = normalizeWords(cleanedRaw)
  const candidateWords = normalizeWords(trimmedCandidate)

  if (rawWords.length === 0 || candidateWords.length === 0) {
    return { ok: false, errors: ['No lexical words after normalization'] }
  }

  // 1. Exact number and digit conservation
  const rawNums = extractNumbers(rawWords, cleanedRaw)
  const candidateNums = extractNumbers(candidateWords, trimmedCandidate)
  if (
    rawNums.length !== candidateNums.length ||
    rawNums.some((val, idx) => val !== candidateNums[idx])
  ) {
    errors.push(
      `Number conservation failed: expected [${rawNums.join(', ')}], got [${candidateNums.join(', ')}]`
    )
  }

  // 2. Canonical Bible book conservation
  const rawBooks = rawWords
    .filter((w) => CANONICAL_BOOK_SET.has(w))
    .map((w) => normalizeBookToken(w))
  const candidateBooks = candidateWords
    .filter((w) => CANONICAL_BOOK_SET.has(w))
    .map((w) => normalizeBookToken(w))

  for (const book of rawBooks) {
    if (!candidateBooks.includes(book)) {
      errors.push(`Bible book dropped or changed: ${book}`)
    }
  }
  for (const book of candidateBooks) {
    if (!rawBooks.includes(book)) {
      const hasNearPhoneticMatch = rawWords.some((w) => charDistance(w, book) <= 2)
      if (!hasNearPhoneticMatch) {
        errors.push(`Hallucinated Bible book not present in source: ${book}`)
      }
    }
  }

  // 3. Word count & word-level edit distance bound
  const wordCountDiff = Math.abs(rawWords.length - candidateWords.length)
  const maxWordCountDiff = Math.max(1, Math.floor(rawWords.length * 0.2))
  if (wordCountDiff > maxWordCountDiff) {
    errors.push(`Word count delta ${wordCountDiff} exceeds max allowed ${maxWordCountDiff}`)
  }

  const wordDist = levenshteinDistance(rawWords, candidateWords)
  const maxAllowedWordDist = Math.max(1, Math.floor(rawWords.length * 0.25))
  if (wordDist > maxAllowedWordDist) {
    errors.push(`Word edit distance ${wordDist} exceeds max allowed ${maxAllowedWordDist}`)
  }

  // 4. Per-word orthographic similarity & overall character edit distance bound
  if (rawWords.length === candidateWords.length) {
    for (let i = 0; i < rawWords.length; i++) {
      if (rawWords[i] !== candidateWords[i]) {
        const dist = charDistance(rawWords[i], candidateWords[i])
        if (dist > 2) {
          errors.push(
            `Substituted word "${rawWords[i]}" -> "${candidateWords[i]}" exceeds character distance limit (dist=${dist})`
          )
        }
      }
    }
  }

  const rawAlnum = rawWords.join('')
  const candidateAlnum = candidateWords.join('')
  const totalCharDist = charDistance(rawAlnum, candidateAlnum)
  const maxCharDist = Math.max(2, Math.floor(rawAlnum.length * 0.18))
  if (totalCharDist > maxCharDist) {
    errors.push(`Character edit distance ${totalCharDist} exceeds max allowed ${maxCharDist}`)
  }

  return {
    ok: errors.length === 0,
    errors
  }
}
