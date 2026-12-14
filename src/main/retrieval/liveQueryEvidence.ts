import { getSqlite } from '../../db/db'
import { normalizeVerseText, toSearchText } from '../../shared/textNormalization'
import { parseCanonicalVerseId } from '../../shared/retrieval/canonicalRef'
import type { SourceHit } from '../../shared/retrieval/fusion'

interface WordingRow {
  id: string
  translationId: string
  wording: string
}
function phraseMatch(words: string): string {
  return '"' + words.replaceAll('"', '""') + '"'
}
function lexicalHits(rows: WordingRow[]): SourceHit[] {
  return rows.map(({ id, translationId }) => ({
    source: 'lexical',
    canonicalVerseId: id,
    translationId,
    rank: 1
  }))
}

// Quotation, reporting and negation are different speech acts, even when the words match.
const REPORTED_WORDING =
  /\b(?:called|titled|named|motto|slogan|poster|film|lyrics|piece|novel|title|song|phrase|denied|deny|denies|whether|what if|suppose|no one believes|did not|didnt|never|not true)\b/u
const QUOTE_CUE =
  /\b(?:scripture|bible|passage|verse|reading|words?)\b.{0,45}\b(?:says?|reads?|written|are|remember)\s*$|\b(?:we|us) (?:will )?(?:read|remember the words)\s*$/u

/** One indexed phrase probe can verify all terminal complete-verse lengths. */
export interface LiveWordingEvidence {
  exact: SourceHit[]
  ambiguous: boolean
  reported?: boolean
  /** Confirm the complete verse against this window before promoting within continuous speech. */
  terminalQuery?: string
}

export function inspectLiveWording(
  query: string,
  translations: readonly string[],
  nearbyVerse?: string
): LiveWordingEvidence {
  const empty = { exact: [], ambiguous: false }
  const normalized = toSearchText(normalizeVerseText(query))
  const words = normalized.split(/\s+/)
  if (words.length < 2 || !translations.length) return empty
  const sqlite = getSqlite()
  const placeholders = translations.map(() => '?').join(',')
  const source = `FROM scripture_fts WHERE scripture_fts MATCH ? AND source = 'verse'
    AND translation_id IN (${placeholders})`
  const terminal = phraseMatch(words.slice(-2).join(' '))
  const suffixes = words
    .slice(-24)
    .map((_, index, tail) => tail.slice(index).join(' '))
    .slice(0, -1)
  const rows = sqlite
    .prepare(
      `SELECT canonical_verse_id AS id, translation_id AS translationId, search_text AS wording
     ${source} AND search_text IN (${suffixes.map(() => '?').join(',')})
     ORDER BY length(search_text) DESC LIMIT 10`
    )
    .all(terminal, ...translations, ...suffixes) as WordingRow[]
  const longest = rows[0]?.wording
  if (longest) {
    const prefix = normalized.slice(0, normalized.length - longest.length).trim()
    const matches = rows.filter((row) => row.wording === longest)
    if (new Set(matches.map((row) => row.id)).size === 1) {
      // Only the nearby clause governs quote intent. A remote report of an earlier
      // discussion mustn't suppress a newly introduced quotation after a sentence end.
      const lastClause =
        query
          .replace(/[.!?;]+\s*$/u, '')
          .split(/[.!?;]/u)
          .at(-1) ?? query
      const clause = toSearchText(normalizeVerseText(lastClause))
      const lead = clause.endsWith(longest) ? clause.slice(0, -longest.length).trim() : prefix
      if (REPORTED_WORDING.test(lead.split(' ').slice(-10).join(' ')))
        return { ...empty, reported: true }
      if (!lead || QUOTE_CUE.test(lead)) return { exact: lexicalHits(matches), ambiguous: false }
      // Preserve the words before the quote. Require an independent semantic vote
      // on that local context before letting a suffix override the full utterance.
      return {
        exact: lexicalHits(matches),
        ambiguous: false,
        terminalQuery: words.slice(-Math.max(6, longest.split(' ').length + 3)).join(' ')
      }
    }
  }

  if (words.length > 3) return empty
  const phrase = phraseMatch(normalized)
  // Distinct passages, irrespective of how many installed Bibles contain them.
  const repeated = sqlite
    .prepare(`SELECT DISTINCT canonical_verse_id ${source} LIMIT 8`)
    .all(phrase, ...translations)
  if (repeated.length < 8) return empty
  const anchor = nearbyVerse && parseCanonicalVerseId(nearbyVerse)
  if (anchor) {
    const ids = Array.from({ length: 11 }, (_, i) => anchor.verse + i - 5)
      .filter((verse) => verse > 0)
      .map((verse) => `${anchor.bookId}.${anchor.chapter}.${verse}`)
    const near = sqlite
      .prepare(
        `SELECT DISTINCT canonical_verse_id AS id, translation_id AS translationId ${source}
       AND canonical_verse_id IN (${ids.map(() => '?').join(',')}) LIMIT 10`
      )
      .all(phrase, ...translations, ...ids) as WordingRow[]
    if (new Set(near.map((row) => row.id)).size === 1) {
      return { exact: lexicalHits(near), ambiguous: false }
    }
  }
  return { exact: [], ambiguous: true }
}

/** A short verse embedded in a longer narrative cannot alone explain the later speech. */
export function incidentalShortVerseIds(
  query: string,
  candidates: string[],
  translations: readonly string[]
): Set<string> {
  const excluded = new Set<string>()
  const normalized = ' ' + toSearchText(normalizeVerseText(query)) + ' '
  if (normalized.trim().split(/\s+/).length < 8 || !candidates.length || !translations.length)
    return excluded
  const rows = getSqlite()
    .prepare(
      `SELECT canonical_verse_id AS id, search_text AS wording FROM bible_verses
    WHERE canonical_verse_id IN (${candidates.map(() => '?')}) AND translation_id IN (${translations.map(() => '?')})`
    )
    .all(...candidates, ...translations) as { id: string; wording: string | null }[]
  for (const { id, wording } of rows) {
    if (!wording || wording.split(' ').length > 5) continue
    const marker = ' ' + wording + ' '
    const start = normalized.lastIndexOf(marker)
    if (
      start >= 0 &&
      normalized
        .slice(start + marker.length)
        .trim()
        .split(/\s+/).length >= 5
    )
      excluded.add(id)
  }
  return excluded
}

const LIVE_OVERLAP_STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'but',
  'by',
  'for',
  'from',
  'had',
  'has',
  'have',
  'he',
  'her',
  'him',
  'his',
  'i',
  'if',
  'in',
  'is',
  'it',
  'me',
  'my',
  'of',
  'on',
  'or',
  'our',
  'shall',
  'she',
  'so',
  'that',
  'the',
  'their',
  'them',
  'then',
  'there',
  'these',
  'they',
  'this',
  'those',
  'to',
  'unto',
  'us',
  'was',
  'we',
  'were',
  'what',
  'when',
  'who',
  'will',
  'with',
  'you',
  'your'
])

function tokenMatchesVerseWord(qToken: string, verseTokens: readonly string[]): boolean {
  for (const vToken of verseTokens) {
    if (vToken === qToken) return true
    if (qToken.length >= 4 && vToken.length >= 4) {
      const prefixLen = Math.min(qToken.length, vToken.length, 5)
      if (prefixLen >= 4 && qToken.slice(0, prefixLen) === vToken.slice(0, prefixLen)) {
        return true
      }
    }
  }
  return false
}

/**
 * Compute partial content-word overlap against stored verses for live semantic candidates
 * so cross-translation quotes (e.g. NIV against WEB) promote without exact FTS AND matches (VRS-354).
 */
export function scoreLiveCandidateOverlap(
  query: string,
  candidates: readonly string[],
  translations: readonly string[]
): Map<string, { overlap: number; count: number }> {
  const result = new Map<string, { overlap: number; count: number }>()
  if (!candidates.length || !translations.length) return result
  const queryTokens = [
    ...new Set(
      toSearchText(normalizeVerseText(query))
        .split(/\s+/)
        .filter((t) => t.length >= 2 && !LIVE_OVERLAP_STOP_WORDS.has(t))
    )
  ]
  if (queryTokens.length < 2) return result

  const rows = getSqlite()
    .prepare(
      `SELECT canonical_verse_id AS id, search_text AS wording FROM bible_verses
       WHERE canonical_verse_id IN (${candidates.map(() => '?').join(',')})
         AND translation_id IN (${translations.map(() => '?').join(',')})`
    )
    .all(...candidates, ...translations) as { id: string; wording: string | null }[]

  for (const row of rows) {
    if (!row.wording) continue
    const verseTokens = row.wording.split(/\s+/).filter(Boolean)
    if (!verseTokens.length) continue
    let count = 0
    for (const qToken of queryTokens) {
      if (tokenMatchesVerseWord(qToken, verseTokens)) count += 1
    }
    const overlap = count / queryTokens.length
    const prev = result.get(row.id)
    if (!prev || count > prev.count || (count === prev.count && overlap > prev.overlap)) {
      result.set(row.id, { overlap, count })
    }
  }
  return result
}
