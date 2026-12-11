import { getSqlite } from '../../db/db'
import { normalizeVerseText, toSearchText } from '../../shared/textNormalization'
import { parseCanonicalVerseId } from '../../shared/retrieval/canonicalRef'
import type { SourceHit } from '../../shared/retrieval/fusion'

/** One indexed phrase probe can verify all terminal complete-verse lengths. */
export interface LiveWordingEvidence {
  exact: SourceHit[]
  ambiguous: boolean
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
  const terminal = '"' + words.slice(-2).join(' ') + '"'
  const suffixes = words.slice(-24).map((_, index, tail) => tail.slice(index).join(' ')).slice(0, -1)
  const rows = sqlite.prepare(
    `SELECT canonical_verse_id AS id, translation_id AS translationId, search_text AS wording
     ${source} AND search_text IN (${suffixes.map(() => '?').join(',')})
     ORDER BY length(search_text) DESC LIMIT 10`
  ).all(terminal, ...translations, ...suffixes) as { id: string; translationId: string; wording: string }[]
  const longest = rows[0]?.wording
  if (longest) {
    const prefix = normalized.slice(0, normalized.length - longest.length).trim()
    // A whole verse can close a clause, or be introduced by a quotation cue.
    // Avoid promoting incidental titles and other substrings inside a sentence.
    const beginsClause = !prefix || /\b(?:and|but|says?|said|reads?|written|are|words|remember)\s*$/u.test(prefix) ||
      /[.!?;:“"]\s*[^.!?;:“"]+$/u.test(query) && toSearchText(normalizeVerseText(query.split(/[.!?;:“"]/u).filter((x) => x.trim()).at(-1) ?? '')) === longest
    const matches = rows.filter((row) => row.wording === longest)
    if (beginsClause && new Set(matches.map((row) => row.id)).size === 1) {
      return { exact: matches.map((row) => ({ source: 'lexical', canonicalVerseId: row.id, translationId: row.translationId, rank: 1 })), ambiguous: false }
    }
  }

  if (words.length > 3) return empty
  const phrase = '"' + normalized + '"'
  // Distinct passages, irrespective of how many installed Bibles contain them.
  const repeated = sqlite.prepare(
    `SELECT DISTINCT canonical_verse_id ${source} LIMIT 8`
  ).all(phrase, ...translations)
  if (repeated.length < 8) return empty
  const anchor = nearbyVerse && parseCanonicalVerseId(nearbyVerse)
  if (anchor) {
    const ids = Array.from({ length: 11 }, (_, i) => anchor.verse + i - 5)
      .filter((verse) => verse > 0).map((verse) => `${anchor.bookId}.${anchor.chapter}.${verse}`)
    const near = sqlite.prepare(
      `SELECT DISTINCT canonical_verse_id AS id, translation_id AS translationId ${source}
       AND canonical_verse_id IN (${ids.map(() => '?').join(',')}) LIMIT 10`
    ).all(phrase, ...translations, ...ids) as { id: string; translationId: string }[]
    if (new Set(near.map((row) => row.id)).size === 1) {
      return { exact: near.map((row) => ({ source: 'lexical', canonicalVerseId: row.id, translationId: row.translationId, rank: 1 })), ambiguous: false }
    }
  }
  return { exact: [], ambiguous: true }
}

/** A short verse embedded in a longer narrative cannot alone explain the later speech. */
export function incidentalShortVerseIds(query: string, candidates: string[], translations: readonly string[]): Set<string> {
  const excluded = new Set<string>()
  const normalized = ' ' + toSearchText(normalizeVerseText(query)) + ' '
  if (normalized.trim().split(/\s+/).length < 8 || !candidates.length || !translations.length) return excluded
  const rows = getSqlite().prepare(
    `SELECT canonical_verse_id AS id, search_text AS wording FROM bible_verses
    WHERE canonical_verse_id IN (${candidates.map(() => '?')}) AND translation_id IN (${translations.map(() => '?')})`
  ).all(...candidates, ...translations) as { id: string; wording: string | null }[]
  for (const { id, wording } of rows) {
    if (!wording || wording.split(' ').length > 5) continue
    const marker = ' ' + wording + ' '
    const start = normalized.lastIndexOf(marker)
    if (start >= 0 && normalized.slice(start + marker.length).trim().split(/\s+/).length >= 5) excluded.add(id)
  }
  return excluded
}
