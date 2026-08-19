import { createHash } from 'node:crypto'
import { normalizeVerseText, toSearchText } from '../../shared/textNormalization'
import { segmentSentences, segmentWords } from '../../shared/textSegmenter'
import { parseCanonicalVerseId } from '../../shared/retrieval/canonicalRef'
import {
  CHUNK_TYPES,
  DEFAULT_CHUNK_PROFILE,
  type ChunkType,
  type RetrievalChunk,
  type VerseRecord
} from '../../shared/retrieval/types'

export { CHUNK_TYPES, DEFAULT_CHUNK_PROFILE }

const CLAUSE_SPLIT = /[,;:]/u

export interface ChunkProfile {
  types: readonly ChunkType[]
}

export function isChunkType(value: string): value is ChunkType {
  return (CHUNK_TYPES as readonly string[]).includes(value)
}

export function hashNormalizedText(normalized: string): string {
  return createHash('sha256').update(normalized, 'utf8').digest('hex')
}

function verseText(verse: VerseRecord): string {
  const provided = verse.normalizedText?.trim()
  if (provided) {
    return provided
  }
  return normalizeVerseText(verse.rawText)
}

function compareCanonical(a: VerseRecord, b: VerseRecord): number {
  const left = parseCanonicalVerseId(a.canonicalVerseId)
  const right = parseCanonicalVerseId(b.canonicalVerseId)
  if (!left || !right) {
    return a.canonicalVerseId.localeCompare(b.canonicalVerseId)
  }
  if (left.bookId !== right.bookId) {
    return left.bookId.localeCompare(right.bookId)
  }
  if (left.chapter !== right.chapter) {
    return left.chapter - right.chapter
  }
  return left.verse - right.verse
}

function makeChunk(args: {
  chunkType: ChunkType
  verses: readonly VerseRecord[]
  text: string
  startSegmentIndex: number | null
  endSegmentIndex: number | null
  sentenceCount: number
}): RetrievalChunk | null {
  const normalized = normalizeVerseText(args.text)
  if (!normalized) {
    return null
  }
  const first = args.verses[0]
  const last = args.verses[args.verses.length - 1]
  if (!first || !last) {
    return null
  }
  const contentHash = hashNormalizedText(normalized)
  const startVerseId = first.canonicalVerseId
  const endVerseId = last.canonicalVerseId
  const seg = `${args.startSegmentIndex ?? 'x'}:${args.endSegmentIndex ?? 'x'}`
  return {
    id: `${args.chunkType}:${first.pivotId}:${startVerseId}:${endVerseId}:${seg}`,
    chunkType: args.chunkType,
    canonicalVerseIds: args.verses.map((verse) => verse.canonicalVerseId),
    pivotId: first.pivotId,
    text: normalized,
    searchText: toSearchText(normalized),
    sentenceCount: args.sentenceCount,
    startVerseId,
    endVerseId,
    startSegmentIndex: args.startSegmentIndex,
    endSegmentIndex: args.endSegmentIndex,
    contentHash
  }
}

function usableVerses(verses: readonly VerseRecord[]): VerseRecord[] {
  return verses.filter((verse) => verse.canonicalVerseId && verseText(verse))
}

function orderedVerses(verses: readonly VerseRecord[]): VerseRecord[] {
  return usableVerses(verses).slice().sort(compareCanonical)
}

function groupByBook(verses: readonly VerseRecord[]): VerseRecord[][] {
  const groups = new Map<string, VerseRecord[]>()
  for (const verse of verses) {
    const parsed = parseCanonicalVerseId(verse.canonicalVerseId)
    const bookId = parsed?.bookId ?? verse.canonicalVerseId
    const list = groups.get(bookId)
    if (list) {
      list.push(verse)
    } else {
      groups.set(bookId, [verse])
    }
  }
  return [...groups.values()]
}

function generateFullVerse(verses: readonly VerseRecord[]): RetrievalChunk[] {
  return verses.flatMap((verse) => {
    const text = verseText(verse)
    const sentences = segmentSentences(verse.rawText, verse.languageTag)
    const chunk = makeChunk({
      chunkType: 'FULL_VERSE',
      verses: [verse],
      text,
      startSegmentIndex: null,
      endSegmentIndex: null,
      sentenceCount: Math.max(1, sentences.length)
    })
    return chunk ? [chunk] : []
  })
}

function generateSentences(verses: readonly VerseRecord[]): RetrievalChunk[] {
  const chunks: RetrievalChunk[] = []
  for (const bookVerses of groupByBook(orderedVerses(verses))) {
    const languageTag = bookVerses[0]?.languageTag
    const parts: { verse: VerseRecord; start: number; end: number }[] = []
    let joined = ''
    for (const verse of bookVerses) {
      const text = verse.rawText.trim()
      if (!text) {
        continue
      }
      if (joined.length > 0) {
        joined += ' '
      }
      const start = joined.length
      joined += text
      parts.push({ verse, start, end: joined.length })
    }

    let cursor = 0
    for (const sentence of segmentSentences(joined, languageTag)) {
      const start = joined.indexOf(sentence.segment, cursor)
      if (start < 0) {
        cursor += sentence.segment.length
        continue
      }
      const end = start + sentence.segment.length
      cursor = end
      const covered = parts
        .filter((part) => part.start < end && part.end > start)
        .map((part) => part.verse)
      const chunk = makeChunk({
        chunkType: 'SENTENCE',
        verses: covered,
        text: sentence.segment,
        startSegmentIndex: null,
        endSegmentIndex: null,
        sentenceCount: 1
      })
      if (chunk) {
        chunks.push(chunk)
      }
    }
  }
  return chunks
}

function phraseClauses(sentence: string): string[] {
  const raw = sentence
    .split(CLAUSE_SPLIT)
    .map((part) => part.trim())
    .filter(Boolean)
  const phrases = raw.filter((part) =>
    segmentWords(part).some((word) => word.isWordLike !== false && word.segment.trim().length > 0)
  )
  if (phrases.length > 0) {
    return phrases
  }
  return sentence.trim() ? [sentence.trim()] : []
}

function generatePhrases(
  verses: readonly VerseRecord[],
  types: ReadonlySet<ChunkType>
): RetrievalChunk[] {
  const chunks: RetrievalChunk[] = []
  for (const verse of verses) {
    const sentences = segmentSentences(verse.rawText, verse.languageTag)
    const phrases = sentences.flatMap((sentence) => phraseClauses(sentence.segment))
    if (types.has('PHRASE')) {
      phrases.forEach((phrase, index) => {
        const chunk = makeChunk({
          chunkType: 'PHRASE',
          verses: [verse],
          text: phrase,
          startSegmentIndex: index,
          endSegmentIndex: index,
          sentenceCount: 1
        })
        if (chunk) {
          chunks.push(chunk)
        }
      })
    }
    if (types.has('PHRASE_SPAN')) {
      for (let index = 0; index < phrases.length - 1; index += 1) {
        const left = phrases[index]
        const right = phrases[index + 1]
        if (!left || !right) {
          continue
        }
        const chunk = makeChunk({
          chunkType: 'PHRASE_SPAN',
          verses: [verse],
          text: `${left} ${right}`,
          startSegmentIndex: index,
          endSegmentIndex: index + 1,
          sentenceCount: 1
        })
        if (chunk) {
          chunks.push(chunk)
        }
      }
    }
  }
  return chunks
}

function generateVerseSpans(verses: readonly VerseRecord[]): RetrievalChunk[] {
  const chunks: RetrievalChunk[] = []
  for (const bookVerses of groupByBook(verses)) {
    for (let index = 0; index < bookVerses.length - 1; index += 1) {
      const current = bookVerses[index]
      const next = bookVerses[index + 1]
      if (!current || !next) {
        continue
      }
      const left = parseCanonicalVerseId(current.canonicalVerseId)
      const right = parseCanonicalVerseId(next.canonicalVerseId)
      const adjacent =
        left &&
        right &&
        left.bookId === right.bookId &&
        (left.chapter === right.chapter
          ? right.verse === left.verse + 1
          : right.chapter === left.chapter + 1 && right.verse === 1)
      if (!adjacent) {
        continue
      }
      const chunk = makeChunk({
        chunkType: 'VERSE_SPAN',
        verses: [current, next],
        text: `${verseText(current)} ${verseText(next)}`,
        startSegmentIndex: null,
        endSegmentIndex: null,
        sentenceCount: 2
      })
      if (chunk) {
        chunks.push(chunk)
      }
    }
  }
  return chunks
}

export function generateChunks(
  verses: readonly VerseRecord[],
  profile: ChunkProfile = { types: DEFAULT_CHUNK_PROFILE }
): RetrievalChunk[] {
  const enabled = new Set(profile.types)
  const filtered = usableVerses(verses)
  const chunks: RetrievalChunk[] = []
  if (enabled.has('FULL_VERSE')) {
    chunks.push(...generateFullVerse(filtered))
  }
  if (enabled.has('SENTENCE')) {
    chunks.push(...generateSentences(filtered))
  }
  if (enabled.has('PHRASE') || enabled.has('PHRASE_SPAN')) {
    chunks.push(...generatePhrases(filtered, enabled))
  }
  if (enabled.has('VERSE_SPAN')) {
    chunks.push(...generateVerseSpans(orderedVerses(filtered)))
  }
  return chunks
}
