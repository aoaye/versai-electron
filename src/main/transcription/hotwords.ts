import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TranscriptionContext } from '../../shared/transcriptionContext'

const NUMBER_PREFIX_WORDS: Record<string, string> = {
  '1': 'FIRST',
  '2': 'SECOND',
  '3': 'THIRD'
}

const DISTINCTIVE_BOOK_SCORE = 3.0
const CUSTOM_HOTWORD_SCORE = 2.6
const HOMOGRAPH_BOOK_SCORE = 1.5
const HOMOGRAPH_BIGRAM_SCORE = 2.8
const SCRIPTURE_CUE_SCORE = 2.2
const DEFAULT_CONTEXT_SCORE = 1.8

const HOMOGRAPH_BOOKS = new Set([
  'ACTS',
  'JOB',
  'NUMBERS',
  'MARK',
  'RUTH',
  'JUDGES',
  'KINGS',
  'JOHN',
  'JAMES',
  'PETER',
  'LUKE',
  'SONG'
])

export function normalizeHotwordPhrase(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9\s'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return ''

  const tokens = cleaned.split(' ').map((token, idx) => {
    if (idx === 0 && NUMBER_PREFIX_WORDS[token]) {
      return NUMBER_PREFIX_WORDS[token]!
    }
    return token.toUpperCase()
  })
  return tokens.join(' ')
}

/**
 * Format Bible book names + active `TranscriptionContext` terms into
 * `sherpa-onnx` `hotwords_file` lines (`PHRASE :score`).
 */
export function buildHotwordsContent(
  context: TranscriptionContext | undefined,
  bookNames: readonly string[] = []
): string {
  const scores = new Map<string, number>()

  for (const name of bookNames) {
    const phrase = normalizeHotwordPhrase(name)
    if (!phrase) continue
    if (HOMOGRAPH_BOOKS.has(phrase)) {
      scores.set(phrase, Math.max(scores.get(phrase) ?? 0, HOMOGRAPH_BOOK_SCORE))
      scores.set(`${phrase} CHAPTER`, HOMOGRAPH_BIGRAM_SCORE)
      scores.set(`BOOK OF ${phrase}`, HOMOGRAPH_BIGRAM_SCORE)
    } else {
      scores.set(phrase, Math.max(scores.get(phrase) ?? 0, DISTINCTIVE_BOOK_SCORE))
    }
  }

  if (bookNames.length > 0) {
    scores.set('CHAPTER', Math.max(scores.get('CHAPTER') ?? 0, SCRIPTURE_CUE_SCORE))
    scores.set('VERSE', Math.max(scores.get('VERSE') ?? 0, SCRIPTURE_CUE_SCORE))
  }

  for (const term of context?.vocabulary ?? []) {
    const phrase = normalizeHotwordPhrase(term)
    if (phrase) {
      scores.set(phrase, Math.max(scores.get(phrase) ?? 0, DEFAULT_CONTEXT_SCORE))
    }
  }

  for (const phraseRaw of context?.phrases ?? []) {
    const phrase = normalizeHotwordPhrase(phraseRaw)
    if (phrase) {
      scores.set(phrase, Math.max(scores.get(phrase) ?? 0, DEFAULT_CONTEXT_SCORE))
    }
  }

  // Persistent custom church hotwords (VRS-346): boost above transient context,
  // while capping single-word Bible homographs so church terms do not hijack book detection.
  for (const customRaw of context?.customVocabulary ?? []) {
    const phrase = normalizeHotwordPhrase(customRaw)
    if (!phrase) continue
    const score = HOMOGRAPH_BOOKS.has(phrase) ? HOMOGRAPH_BOOK_SCORE : CUSTOM_HOTWORD_SCORE
    scores.set(phrase, Math.max(scores.get(phrase) ?? 0, score))
  }

  if (scores.size === 0) return ''
  return [...scores.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([phrase, score]) => `${phrase} :${score.toFixed(1)}`)
    .join('\n')
    .concat('\n')
}

export function hashHotwordsContent(content: string): string {
  return createHash('sha256').update(content).digest('hex')
}

export function writeHotwordsFile(content: string, dir?: string): string {
  const targetDir = dir ?? join(tmpdir(), 'versai-asr-hotwords')
  mkdirSync(targetDir, { recursive: true })
  const filePath = join(targetDir, 'hotwords.txt')
  writeFileSync(filePath, content, 'utf8')
  return filePath
}
