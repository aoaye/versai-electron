import { levenshteinDistance } from '../../shared/textDistance'
import {
  parseCustomHotwords,
  type CustomHotwordEntry
} from '../../shared/transcription/customHotwords'

/**
 * Built-in protected tokens (Bible book words + high-frequency English words)
 * that phonetic/edit-distance fallback must never rewrite (VRS-346).
 * Explicit user-defined `canonical = alias` mappings still apply when configured.
 */
const DEFAULT_PROTECTED_WORDS = new Set<string>([
  // 66 Protestant Bible book name tokens (lowercased)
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
  'solomon',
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
  'revelation',
  'revelations',
  // Common 5+ char English words frequently spoken in church services
  'about',
  'above',
  'after',
  'again',
  'against',
  'always',
  'among',
  'another',
  'around',
  'because',
  'before',
  'being',
  'believe',
  'between',
  'bible',
  'bless',
  'blessed',
  'blessing',
  'bring',
  'brother',
  'brothers',
  'called',
  'cannot',
  'chapter',
  'children',
  'christ',
  'christian',
  'church',
  'coming',
  'could',
  'cross',
  'death',
  'earth',
  'eternal',
  'every',
  'everyone',
  'everything',
  'faith',
  'faithful',
  'father',
  'first',
  'follow',
  'forever',
  'forgive',
  'friend',
  'friends',
  'glory',
  'going',
  'gospel',
  'grace',
  'great',
  'ground',
  'hands',
  'happen',
  'heart',
  'hearts',
  'heaven',
  'heavens',
  'hello',
  'house',
  'inside',
  'jesus',
  'kingdom',
  'light',
  'listen',
  'living',
  'looking',
  'lords',
  'loves',
  'loving',
  'making',
  'mercy',
  'might',
  'moment',
  'morning',
  'mother',
  'music',
  'never',
  'night',
  'nothing',
  'other',
  'others',
  'outside',
  'peace',
  'people',
  'place',
  'please',
  'power',
  'praise',
  'prayer',
  'prayers',
  'preach',
  'presence',
  'promise',
  'promises',
  'reading',
  'really',
  'remember',
  'right',
  'righteous',
  'salvation',
  'saying',
  'scripture',
  'scriptures',
  'second',
  'service',
  'shall',
  'should',
  'since',
  'sister',
  'sisters',
  'something',
  'songs',
  'speak',
  'speaking',
  'spirit',
  'stand',
  'standing',
  'start',
  'still',
  'stone',
  'story',
  'strength',
  'sunday',
  'table',
  'thank',
  'thanks',
  'their',
  'there',
  'these',
  'thing',
  'things',
  'think',
  'third',
  'those',
  'thought',
  'three',
  'through',
  'today',
  'together',
  'tonight',
  'toward',
  'truth',
  'under',
  'understand',
  'until',
  'verse',
  'verses',
  'voice',
  'water',
  'welcome',
  'where',
  'which',
  'while',
  'whole',
  'whose',
  'without',
  'woman',
  'women',
  'words',
  'world',
  'worship',
  'worth',
  'would',
  'years',
  'young'
])

const MIN_SINGLE_WORD_LEN = 5
const MIN_JOIN_WORD_LEN = 8
const MIN_MULTI_WORD_JOIN_LEN = 7
const MAX_MULTI_WORD_SPAN = 4

const WORD_TOKEN_RE = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu
const CURLY_APOS_RE = /[\u2018\u2019]/g
const POSSESSIVE_SUFFIX_RE = /(['’]s)$/iu

function splitPossessive(raw: string): { base: string; suffix: string } {
  const match = POSSESSIVE_SUFFIX_RE.exec(raw)
  if (!match) return { base: raw, suffix: '' }
  return { base: raw.slice(0, match.index), suffix: match[1]! }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function normalizeForMatch(value: string): string {
  return value.replace(CURLY_APOS_RE, "'").toLowerCase()
}

function stripNonLetters(value: string): string {
  return normalizeForMatch(value).replace(/[^\p{L}\p{N}]/gu, '')
}

/**
 * Lightweight phonetic skeleton tailored for English/proper-noun ASR confusions.
 * Preserves the initial consonant class, collapses common digraphs (`ph`->`f`,
 * `sh`/`ch`->`x`, `ck`/`q`->`k`, `dg`->`j`, `wh`->`w`, `wr`->`r`, `kn`->`n`),
 * strips non-initial vowels/h/w/y, and collapses duplicate consonants.
 */
function phoneticKey(raw: string): string {
  let s = stripNonLetters(raw)
  if (!s) return ''

  s = s
    .replace(/^kn/, 'n')
    .replace(/^wr/, 'r')
    .replace(/^gn/, 'n')
    .replace(/^wh/, 'w')
    .replace(/ph/g, 'f')
    .replace(/sch/g, 'sk')
    .replace(/sh/g, 'x')
    .replace(/ch/g, 'x')
    .replace(/th/g, '0')
    .replace(/ck/g, 'k')
    .replace(/dg/g, 'j')
    .replace(/ce/g, 'se')
    .replace(/ci/g, 'si')
    .replace(/cy/g, 'sy')
    .replace(/q/g, 'k')
    .replace(/c/g, 'k')
    .replace(/z/g, 's')
    .replace(/v/g, 'f')

  const first = s[0]!
  const rest = s.slice(1).replace(/[aeiouhwy]/g, '')
  let out = first
  for (let i = 0; i < rest.length; i += 1) {
    const ch = rest[i]!
    if (ch !== out[out.length - 1]) out += ch
  }
  return out
}

function maxEditDistance(length: number): number {
  if (length < MIN_SINGLE_WORD_LEN) return 0
  return length <= 8 ? 1 : 2
}

interface IndexedCanonical {
  readonly canonical: string
  readonly lower: string
  readonly compact: string
  readonly key: string
  readonly words: readonly string[]
  readonly wordCount: number
  readonly maxDist: number
}

interface TokenMatch {
  readonly start: number
  readonly end: number
  readonly raw: string
  readonly lower: string
}

function applyCanonicalCase(source: string, canonical: string): string {
  if (source.length > 1 && source === source.toUpperCase() && /[A-Z]/.test(source)) {
    return canonical.toUpperCase()
  }
  return canonical
}

function tokenizeWithOffsets(text: string): TokenMatch[] {
  WORD_TOKEN_RE.lastIndex = 0
  const tokens: TokenMatch[] = []
  let match: RegExpExecArray | null
  while ((match = WORD_TOKEN_RE.exec(text)) !== null) {
    tokens.push({
      start: match.index,
      end: match.index + match[0].length,
      raw: match[0],
      lower: normalizeForMatch(match[0])
    })
  }
  return tokens
}

export interface HotwordCorrectorOptions {
  readonly protectedWords?: ReadonlySet<string>
}

/**
 * Deterministic, cross-backend post-ASR vocabulary corrector (VRS-346).
 *
 * Pass 1: Precompiled longest-first explicit alias replacement (`canonical = alias`).
 * Pass 2: Conservative phonetic + bounded Levenshtein correction (including
 * 2-word-to-1-canonical splits such as `"living stone"` -> `"Livingstone"`).
 */
export class HotwordCorrector {
  private entries: readonly CustomHotwordEntry[] = []
  private isEmpty = true
  private aliasRegex: RegExp | null = null
  private aliasMap = new Map<string, string>()
  private singleWordByKey = new Map<string, IndexedCanonical[]>()
  private joinWordByKey = new Map<string, IndexedCanonical[]>()
  private multiWordByCount = new Map<number, IndexedCanonical[]>()
  private readonly protectedWords: ReadonlySet<string>

  constructor(entries: readonly CustomHotwordEntry[] = [], options: HotwordCorrectorOptions = {}) {
    if (options.protectedWords) {
      const merged = new Set(DEFAULT_PROTECTED_WORDS)
      for (const word of options.protectedWords) {
        const cleaned = normalizeForMatch(word).trim()
        if (cleaned) merged.add(cleaned)
      }
      this.protectedWords = merged
    } else {
      this.protectedWords = DEFAULT_PROTECTED_WORDS
    }
    this.setEntries(entries)
  }

  getEntries(): readonly CustomHotwordEntry[] {
    return this.entries
  }

  setEntries(entries: readonly CustomHotwordEntry[]): void {
    this.entries = [...entries]
    this.aliasRegex = null
    this.aliasMap = new Map()
    this.singleWordByKey = new Map()
    this.joinWordByKey = new Map()
    this.multiWordByCount = new Map()

    if (this.entries.length === 0) {
      this.isEmpty = true
      return
    }

    const aliasList: { alias: string; canonical: string }[] = []
    const seenAliases = new Set<string>()

    for (const entry of this.entries) {
      const canonical = entry.canonical.trim()
      if (!canonical) continue

      for (const aliasRaw of entry.aliases) {
        const alias = normalizeForMatch(aliasRaw).trim()
        if (!alias || alias === canonical.toLowerCase() || seenAliases.has(alias)) continue
        seenAliases.add(alias)
        aliasList.push({ alias, canonical })
        this.aliasMap.set(alias, canonical)
      }

      const lower = normalizeForMatch(canonical)
      const words = lower.split(/\s+/).filter(Boolean)
      const compact = stripNonLetters(lower)
      const key = phoneticKey(compact)
      if (!key) continue

      const indexed: IndexedCanonical = {
        canonical,
        lower,
        compact,
        key,
        words,
        wordCount: words.length,
        maxDist: maxEditDistance(compact.length)
      }

      if (words.length === 1 && compact.length >= MIN_SINGLE_WORD_LEN) {
        const bucket = this.singleWordByKey.get(key)
        if (bucket) bucket.push(indexed)
        else this.singleWordByKey.set(key, [indexed])

        if (compact.length >= MIN_JOIN_WORD_LEN) {
          const jBucket = this.joinWordByKey.get(key)
          if (jBucket) jBucket.push(indexed)
          else this.joinWordByKey.set(key, [indexed])
        }
      } else if (
        words.length >= 2 &&
        words.length <= MAX_MULTI_WORD_SPAN &&
        compact.length >= MIN_MULTI_WORD_JOIN_LEN
      ) {
        const mBucket = this.multiWordByCount.get(words.length)
        if (mBucket) mBucket.push(indexed)
        else this.multiWordByCount.set(words.length, [indexed])
      }
    }

    if (aliasList.length > 0) {
      // Longest-first so `living stone church` wins over `living stone`.
      // Allow straight or curly apostrophes in hypotheses to match normalized aliases.
      aliasList.sort((a, b) => b.alias.length - a.alias.length)
      const pattern = aliasList
        .map((item) => escapeRegex(item.alias).replace(/'/g, "['’]"))
        .join('|')
      this.aliasRegex = new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, 'giu')
    }

    this.isEmpty =
      this.aliasRegex === null &&
      this.singleWordByKey.size === 0 &&
      this.joinWordByKey.size === 0 &&
      this.multiWordByCount.size === 0
  }

  /** Replace raw persisted settings text directly. */
  setEntriesFromSetting(raw: string): void {
    this.setEntries(parseCustomHotwords(raw).entries)
  }

  /** Apply Pass 1 (explicit aliases) and Pass 2 (phonetic/edit-distance) to a hypothesis. */
  correct(text: string): string {
    if (this.isEmpty || !text) return text

    // Pass 1: Explicit aliases (longest-first, single pass to prevent chained re-rewrites).
    const segments: { text: string; locked: boolean }[] = []
    if (this.aliasRegex) {
      this.aliasRegex.lastIndex = 0
      let cursor = 0
      let match: RegExpExecArray | null
      while ((match = this.aliasRegex.exec(text)) !== null) {
        if (match.index > cursor) {
          segments.push({ text: text.slice(cursor, match.index), locked: false })
        }
        const matchedText = match[0]
        const lookupKey = normalizeForMatch(matchedText)
        const canonical = this.aliasMap.get(lookupKey)
        segments.push({
          text: canonical ? applyCanonicalCase(matchedText, canonical) : matchedText,
          locked: true
        })
        cursor = match.index + matchedText.length
      }
      if (cursor < text.length) {
        segments.push({ text: text.slice(cursor), locked: false })
      }
    } else {
      segments.push({ text, locked: false })
    }

    const hasPhoneticIndex =
      this.singleWordByKey.size > 0 || this.joinWordByKey.size > 0 || this.multiWordByCount.size > 0
    if (!hasPhoneticIndex) {
      return segments.map((s) => s.text).join('')
    }

    // Pass 2: Conservative phonetic + bounded Levenshtein matching on unlocked segments only.
    const out: string[] = []
    for (const seg of segments) {
      out.push(seg.locked ? seg.text : this.correctSegmentPhonetic(seg.text))
    }
    return out.join('')
  }

  private correctSegmentPhonetic(segment: string): string {
    const tokens = tokenizeWithOffsets(segment)
    if (tokens.length === 0) return segment

    const parts: string[] = []
    let cursor = 0
    let i = 0

    while (i < tokens.length) {
      const tok = tokens[i]!

      // 2a. Multi-word canonical window match (k = MAX_MULTI_WORD_SPAN down to 2).
      const multiHit = this.matchMultiWord(segment, tokens, i)
      if (multiHit) {
        if (multiHit.exact) {
          i += multiHit.wordCount
          continue
        }
        const lastTok = tokens[i + multiHit.wordCount - 1]!
        if (tok.start > cursor) parts.push(segment.slice(cursor, tok.start))
        const { base: spanBase, suffix } = splitPossessive(segment.slice(tok.start, lastTok.end))
        parts.push(applyCanonicalCase(spanBase, multiHit.canonical) + suffix)
        cursor = lastTok.end
        i += multiHit.wordCount
        continue
      }

      // 2b. 2-word split -> 1-word canonical join (e.g. "living stone" -> "Livingstone",
      // "living stone’s" -> "Livingstone’s").
      const joinHit = this.matchTwoWordJoin(segment, tokens, i)
      if (joinHit) {
        if (tok.start > cursor) parts.push(segment.slice(cursor, tok.start))
        const lastTok = tokens[i + 1]!
        const { base: spanBase, suffix } = splitPossessive(segment.slice(tok.start, lastTok.end))
        parts.push(applyCanonicalCase(spanBase, joinHit.canonical) + suffix)
        cursor = lastTok.end
        i += 2
        continue
      }

      // 2c. Single-word phonetic + bounded Levenshtein match.
      const singleHit = this.matchSingleWord(tok)
      if (singleHit) {
        if (tok.start > cursor) parts.push(segment.slice(cursor, tok.start))
        const { base: tokBase, suffix } = splitPossessive(tok.raw)
        parts.push(applyCanonicalCase(tokBase, singleHit.canonical) + suffix)
        cursor = tok.end
        i += 1
        continue
      }

      i += 1
    }

    if (cursor < segment.length) {
      parts.push(segment.slice(cursor))
    }
    return parts.length === 0 ? segment : parts.join('')
  }

  private matchSingleWord(tok: TokenMatch): IndexedCanonical | null {
    const { base } = splitPossessive(tok.lower)
    const compact = stripNonLetters(base)
    if (compact.length < MIN_SINGLE_WORD_LEN) return null
    if (this.protectedWords.has(base) || this.protectedWords.has(compact)) return null

    const key = phoneticKey(compact)
    if (!key) return null
    const bucket = this.singleWordByKey.get(key)
    if (!bucket) return null

    let best: IndexedCanonical | null = null
    let bestDist = Infinity
    for (const candidate of bucket) {
      if (candidate.lower === base || candidate.compact === compact) return null // Already exact match
      const allowed = Math.min(maxEditDistance(compact.length), candidate.maxDist)
      if (allowed <= 0) continue
      const dist = levenshteinDistance(compact, candidate.compact, allowed)
      if (dist <= allowed && dist < bestDist) {
        best = candidate
        bestDist = dist
      }
    }
    return best
  }

  private matchTwoWordJoin(
    segment: string,
    tokens: readonly TokenMatch[],
    index: number
  ): IndexedCanonical | null {
    if (this.joinWordByKey.size === 0 || index + 1 >= tokens.length) return null
    const t1 = tokens[index]!
    const t2 = tokens[index + 1]!
    // Only join tokens separated by whitespace (not punctuation like commas or periods).
    const between = segment.slice(t1.end, t2.start)
    if (!/^\s+$/.test(between)) return null

    const { base: t2Base } = splitPossessive(t2.lower)
    const joined = stripNonLetters(t1.lower + t2Base)
    if (joined.length < MIN_JOIN_WORD_LEN) return null
    const key = phoneticKey(joined)
    if (!key) return null
    const bucket = this.joinWordByKey.get(key)
    if (!bucket) return null

    let best: IndexedCanonical | null = null
    let bestDist = Infinity
    for (const candidate of bucket) {
      const dist = levenshteinDistance(joined, candidate.compact, 1)
      if (dist <= 1 && dist < bestDist) {
        best = candidate
        bestDist = dist
      }
    }
    return best
  }

  private matchMultiWord(
    segment: string,
    tokens: readonly TokenMatch[],
    index: number
  ): { canonical: string; wordCount: number; exact: boolean } | null {
    if (this.multiWordByCount.size === 0) return null
    for (let k = Math.min(MAX_MULTI_WORD_SPAN, tokens.length - index); k >= 2; k -= 1) {
      const bucket = this.multiWordByCount.get(k)
      if (!bucket) continue

      let whitespaceOnly = true
      for (let j = 0; j < k - 1; j += 1) {
        if (!/^\s+$/.test(segment.slice(tokens[index + j]!.end, tokens[index + j + 1]!.start))) {
          whitespaceOnly = false
          break
        }
      }
      if (!whitespaceOnly) continue

      const spanWords = tokens
        .slice(index, index + k)
        .map((t, idx) => (idx === k - 1 ? splitPossessive(t.lower).base : t.lower))
      const joinedPhrase = spanWords.join(' ')
      const compactSpan = stripNonLetters(joinedPhrase)
      if (compactSpan.length < MIN_MULTI_WORD_JOIN_LEN) continue
      const spanKey = phoneticKey(compactSpan)
      if (!spanKey) continue

      const allProtected = spanWords.every((w) => this.protectedWords.has(w))
      for (const candidate of bucket) {
        if (candidate.lower === joinedPhrase) {
          return { canonical: candidate.canonical, wordCount: k, exact: true }
        }
        if (allProtected || candidate.key !== spanKey) continue
        const dist = levenshteinDistance(compactSpan, candidate.compact, 2)
        if (dist <= 2) return { canonical: candidate.canonical, wordCount: k, exact: false }
      }
    }
    return null
  }
}

let singleton: HotwordCorrector | null = null

export function getHotwordCorrector(): HotwordCorrector {
  if (!singleton) singleton = new HotwordCorrector()
  return singleton
}

export function setHotwordCorrectorForTests(next: HotwordCorrector | null): void {
  singleton = next
}

/**
 * Apply hotword correction to an incoming ASR hypothesis unless song/worship mode
 * is active (VRS-346 / BLW corpus finding).
 */
export function applyHypothesisHotwordCorrection<T extends { text: string }>(
  rawHypothesis: T,
  isSongMode: boolean,
  corrector: Pick<HotwordCorrector, 'correct'>
): T {
  if (isSongMode) return rawHypothesis
  const correctedText = corrector.correct(rawHypothesis.text)
  return correctedText === rawHypothesis.text
    ? rawHypothesis
    : { ...rawHypothesis, text: correctedText }
}
