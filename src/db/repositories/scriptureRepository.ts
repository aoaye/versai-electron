import { eq, and, asc, sql, gte, lte, inArray } from 'drizzle-orm'
import { getDb } from '../db'
import { bibleTranslations, bibleVerses, favoriteScriptures } from '../schema'
import { mapBibleVerse } from '../mapBibleVerse'
import { hasCompleteChapterRange, parseCanonicalVerseId } from '../../shared/retrieval/canonicalRef'
import {
  getBookAbbreviationForNumber,
  getBookDisplayNameForNumber,
  getBookNumberForId
} from './bookAliasRepository'
import { resolveAliasLanguageTag } from '../../shared/bookAliasNormalization'
import {
  CANONICAL_VERSE_RANGE_MAX_SPAN,
  getCanonicalVerse,
  getCanonicalVersesInRange
} from './canonRepository'
import { toCanonicalSpans } from './scriptureCanonicalRepository'
import { toCanonical } from './alignmentRepository'
import { boundingRange, normalizeSegments } from '../../shared/scriptureReference'
import type {
  CanonicalRef,
  HydratedCanonicalRef,
  ScriptureSelection,
  ScriptureSelectionVerses,
  ScriptureSearchHit,
  VerseSegment
} from '../../shared/types'
import type { RetrievalSource } from '../../shared/retrieval/fusion'

export type {
  ScriptureBookInfo,
  ScriptureVerseInfo,
  FavoriteScriptureInfo,
  HydratedCanonicalRef
} from '../../shared/types'
import type {
  ScriptureBookInfo,
  ScriptureVerseInfo,
  FavoriteScriptureInfo
} from '../../shared/types'

const verseSelect = {
  id: bibleVerses.id,
  translationId: bibleVerses.translationId,
  bookNumber: bibleVerses.bookNumber,
  chapter: bibleVerses.chapter,
  verse: bibleVerses.verse,
  text: bibleVerses.text
}

function getTranslationLanguageTag(translationId: string): string {
  const row = getDb()
    .select({ languageTag: bibleTranslations.languageTag })
    .from(bibleTranslations)
    .where(eq(bibleTranslations.id, translationId))
    .get()
  return resolveAliasLanguageTag(row?.languageTag)
}

function expandCanonicalRef(ref: CanonicalRef): string[] {
  if ('canonicalVerseId' in ref) {
    return [ref.canonicalVerseId]
  }
  const start = getCanonicalVerse(ref.startId)
  const end = getCanonicalVerse(ref.endId)
  if (!start || !end) return []
  if (end.ordinal - start.ordinal + 1 > CANONICAL_VERSE_RANGE_MAX_SPAN) {
    throw new Error(`Canonical verse range span exceeds ${CANONICAL_VERSE_RANGE_MAX_SPAN} verses`)
  }
  return getCanonicalVersesInRange(start.ordinal, end.ordinal).map((verse) => verse.id)
}

function parseFavoriteSegments(row: {
  segmentsJson: string | null
  bookNumber: number
  bookName: string
  chapter: number
  verseStart: number
  verseEnd: number
}): VerseSegment[] {
  if (row.segmentsJson) {
    try {
      const parsed = JSON.parse(row.segmentsJson) as VerseSegment[]
      if (Array.isArray(parsed) && parsed.length > 0) {
        return normalizeSegments(parsed)
      }
    } catch {
      // fall through to legacy columns
    }
  }
  if (row.verseStart == null) {
    return [{ bookNumber: row.bookNumber, bookName: row.bookName, chapter: row.chapter }]
  }
  return normalizeSegments([
    {
      bookNumber: row.bookNumber,
      bookName: row.bookName,
      chapter: row.chapter,
      start: row.verseStart,
      end: row.verseEnd
    }
  ])
}

function mapFavoriteRow(row: typeof favoriteScriptures.$inferSelect): FavoriteScriptureInfo {
  const segments = parseFavoriteSegments({
    segmentsJson: row.segmentsJson,
    bookNumber: row.bookNumber,
    bookName: row.bookName,
    chapter: row.chapter,
    verseStart: row.verseStart,
    verseEnd: row.verseEnd
  })
  const bounds = boundingRange(segments)
  return {
    id: row.id,
    bookNumber: bounds?.bookNumber ?? row.bookNumber,
    bookName: bounds?.bookName ?? row.bookName,
    chapter: bounds?.chapter ?? row.chapter,
    verseStart: bounds?.verseStart ?? row.verseStart,
    verseEnd: bounds?.verseEnd ?? row.verseEnd,
    segments,
    createdAt: row.createdAt
  }
}

/**
 * Fetch list of distinct books available in a translation.
 */
export async function getBooksForTranslation(translationId: string): Promise<ScriptureBookInfo[]> {
  const db = getDb()
  const languageTag = getTranslationLanguageTag(translationId)
  return db
    .select({
      bookNumber: bibleVerses.bookNumber
    })
    .from(bibleVerses)
    .where(eq(bibleVerses.translationId, translationId))
    .groupBy(bibleVerses.bookNumber)
    .orderBy(asc(bibleVerses.bookNumber))
    .all()
    .map(({ bookNumber }) => ({
      bookNumber,
      bookName: getBookDisplayNameForNumber(bookNumber, languageTag),
      bookAbbreviation: getBookAbbreviationForNumber(bookNumber, languageTag)
    }))
}

/**
 * Get count of chapters in a specific book.
 */
export async function getChaptersCount(translationId: string, bookNumber: number): Promise<number> {
  const db = getDb()
  const result = db
    .select({
      chapter: bibleVerses.chapter
    })
    .from(bibleVerses)
    .where(
      and(eq(bibleVerses.translationId, translationId), eq(bibleVerses.bookNumber, bookNumber))
    )
    .groupBy(bibleVerses.chapter)
    .all()
  return result.length
}

/**
 * Get count of verses in a specific chapter of a book.
 */
export async function getVersesCount(
  translationId: string,
  bookNumber: number,
  chapter: number
): Promise<number> {
  const db = getDb()
  const result = db
    .select({
      verse: bibleVerses.verse
    })
    .from(bibleVerses)
    .where(
      and(
        eq(bibleVerses.translationId, translationId),
        eq(bibleVerses.bookNumber, bookNumber),
        eq(bibleVerses.chapter, chapter)
      )
    )
    .all()
  return result.length
}

/**
 * Get verses by book, chapter, and verse range.
 */
export async function getVersesByRange(
  translationId: string,
  bookNumber: number,
  chapter: number,
  start?: number | null,
  end?: number | null
): Promise<ScriptureVerseInfo[]> {
  const db = getDb()
  const conditions = [
    eq(bibleVerses.translationId, translationId),
    eq(bibleVerses.bookNumber, bookNumber),
    eq(bibleVerses.chapter, chapter)
  ]

  if (start !== undefined && start !== null) {
    if (end !== undefined && end !== null && end >= start) {
      conditions.push(gte(bibleVerses.verse, start))
      conditions.push(lte(bibleVerses.verse, end))
    } else {
      conditions.push(eq(bibleVerses.verse, start))
    }
  }

  const languageTag = getTranslationLanguageTag(translationId)
  return db
    .select(verseSelect)
    .from(bibleVerses)
    .where(and(...conditions))
    .orderBy(asc(bibleVerses.verse))
    .all()
    .map((row) => mapBibleVerse(row, languageTag))
}

/**
 * Fetch translation rows for canonical refs, preserving caller order.
 */
export async function getVersesByCanonicalIds(
  translationId: string,
  refs: readonly CanonicalRef[]
): Promise<ScriptureVerseInfo[]> {
  const orderedIds: string[] = []
  for (const ref of refs) {
    orderedIds.push(...expandCanonicalRef(ref))
  }
  if (orderedIds.length === 0) return []

  const uniqueIds = [...new Set(orderedIds)]
  const db = getDb()
  const languageTag = getTranslationLanguageTag(translationId)
  const rows = db
    .select({
      ...verseSelect,
      canonicalVerseId: bibleVerses.canonicalVerseId
    })
    .from(bibleVerses)
    .where(
      and(
        eq(bibleVerses.translationId, translationId),
        inArray(bibleVerses.canonicalVerseId, uniqueIds)
      )
    )
    .all()

  const lookup = new Map(
    rows.filter((row) => row.canonicalVerseId).map((row) => [row.canonicalVerseId as string, row])
  )

  const result: ScriptureVerseInfo[] = []
  for (const id of orderedIds) {
    const row = lookup.get(id)
    if (row) {
      result.push(mapBibleVerse(row, languageTag))
    }
  }
  return result
}

/**
 * Attach secondary translation snippets to keyword search hits via canonical ids.
 */
export async function enrichSearchHitsWithSecondary(
  primaryTranslationId: string,
  secondaryTranslationId: string,
  hits: readonly ScriptureVerseInfo[]
): Promise<ScriptureSearchHit[]> {
  const enriched: ScriptureSearchHit[] = []
  for (const hit of hits) {
    const resolution = toCanonical(primaryTranslationId, {
      bookNumber: hit.bookNumber,
      chapter: hit.chapter,
      verse: hit.verse
    })
    let secondarySnippet: string | undefined
    if (resolution) {
      const canonicalId =
        resolution.kind === 'MERGED'
          ? resolution.canonicalSpan.startId
          : resolution.kind === 'ONE_TO_ONE' ||
              resolution.kind === 'OFFSET' ||
              resolution.kind === 'SPLIT'
            ? resolution.canonicalVerseId
            : null
      if (canonicalId) {
        const rows = await getVersesByCanonicalIds(secondaryTranslationId, [
          { canonicalVerseId: canonicalId }
        ])
        secondarySnippet = rows[0]?.text
      }
    }
    enriched.push({ ...hit, secondarySnippet })
  }
  return enriched
}

export async function getVersesForSelection(
  translationId: string,
  selection: ScriptureSelection
): Promise<ScriptureVerseInfo[]> {
  const refs = await toCanonicalSpans({ ...selection, translationId })
  return getVersesByCanonicalIds(translationId, refs)
}

export interface ResolveSelectionVersesOptions {
  includeSecondary?: boolean
}

/**
 * Load primary (and optionally secondary) verse rows for a selection in one canonical pass.
 */
export async function resolveSelectionVerses(
  selection: ScriptureSelection,
  options?: ResolveSelectionVersesOptions
): Promise<ScriptureSelectionVerses> {
  const primary = await getVersesForSelection(selection.translationId, selection)
  if (!options?.includeSecondary || !selection.secondaryTranslationId) {
    return { primary }
  }
  const refs = await toCanonicalSpans({
    ...selection,
    translationId: selection.translationId
  })
  const secondary = await getVersesByCanonicalIds(selection.secondaryTranslationId, refs)
  return { primary, secondary }
}

/**
 * Get every verse in a book, ordered by chapter then verse.
 */
export async function getVersesByBook(
  translationId: string,
  bookNumber: number
): Promise<ScriptureVerseInfo[]> {
  const db = getDb()
  const languageTag = getTranslationLanguageTag(translationId)
  return db
    .select(verseSelect)
    .from(bibleVerses)
    .where(
      and(eq(bibleVerses.translationId, translationId), eq(bibleVerses.bookNumber, bookNumber))
    )
    .orderBy(asc(bibleVerses.chapter), asc(bibleVerses.verse))
    .all()
    .map((row) => mapBibleVerse(row, languageTag))
}

/**
 * Search Bible text by keyword.
 */
export async function searchVerses(
  translationId: string,
  query: string,
  limit = 100
): Promise<ScriptureVerseInfo[]> {
  const db = getDb()
  const languageTag = getTranslationLanguageTag(translationId)
  return db
    .select(verseSelect)
    .from(bibleVerses)
    .where(
      and(
        eq(bibleVerses.translationId, translationId),
        sql`${bibleVerses.text} LIKE ${`%${query.replace(/[\\%_]/g, '\\$&')}%`} ESCAPE '\\'`
      )
    )
    .orderBy(asc(bibleVerses.bookNumber), asc(bibleVerses.chapter), asc(bibleVerses.verse))
    .limit(limit)
    .all()
    .map((row) => mapBibleVerse(row, languageTag))
}

/**
 * Resolve retrieval candidates (canonical ids) into display verses for one translation.
 */
export async function hydrateCanonicalRefs(
  translationId: string,
  refs: readonly {
    canonicalVerseId: string
    spanEndVerseId: string
    score: number
    sources: RetrievalSource[]
  }[]
): Promise<HydratedCanonicalRef[]> {
  const hydrated: HydratedCanonicalRef[] = []
  candidates: for (const ref of refs) {
    const start = parseCanonicalVerseId(ref.canonicalVerseId)
    const end = parseCanonicalVerseId(ref.spanEndVerseId || ref.canonicalVerseId)
    if (!start || !end || start.bookId !== end.bookId) continue
    if (end.chapter < start.chapter) continue
    const bookNumber = getBookNumberForId(start.bookId)
    if (bookNumber == null) continue

    const verses: ScriptureVerseInfo[] = []
    for (let chapter = start.chapter; chapter <= end.chapter; chapter += 1) {
      const from = chapter === start.chapter ? start.verse : 1
      const to = chapter === end.chapter ? end.verse : Number.MAX_SAFE_INTEGER
      const chapterVerses = await getVersesByRange(translationId, bookNumber, chapter, from, to)
      if (!hasCompleteChapterRange(chapterVerses, translationId, bookNumber, chapter, from, to))
        continue candidates
      verses.push(...chapterVerses)
    }
    const first = verses[0]
    if (!first) continue
    hydrated.push({
      canonicalVerseId: ref.canonicalVerseId,
      spanEndVerseId: ref.spanEndVerseId || ref.canonicalVerseId,
      bookNumber: first.bookNumber,
      bookName: first.bookName,
      bookAbbreviation: first.bookAbbreviation,
      chapter: first.chapter,
      verseStart: start.verse,
      verseEnd: end.verse,
      endChapter: end.chapter,
      text: verses.map((verse) => verse.text).join(' '),
      score: ref.score,
      sources: ref.sources
    })
  }
  return hydrated
}

/**
 * Get all favorite scriptures.
 */
export async function getFavoriteScriptures(): Promise<FavoriteScriptureInfo[]> {
  const db = getDb()
  return db
    .select()
    .from(favoriteScriptures)
    .orderBy(asc(favoriteScriptures.createdAt))
    .all()
    .map(mapFavoriteRow)
}

/**
 * Add a scripture passage to favorites.
 */
export async function addFavoriteScripture(
  segments: VerseSegment[]
): Promise<FavoriteScriptureInfo> {
  const normalized = normalizeSegments(segments)
  const bounds = boundingRange(normalized)
  if (!bounds) {
    throw new Error('Favorite scripture requires at least one verse segment')
  }

  const db = getDb()
  const id = Math.random().toString(36).substring(2, 9)
  const newItem = {
    id,
    bookNumber: bounds.bookNumber,
    bookName: bounds.bookName,
    chapter: bounds.chapter,
    verseStart: bounds.verseStart ?? 1,
    verseEnd: bounds.verseEnd ?? bounds.verseStart ?? 1,
    segmentsJson: JSON.stringify(normalized),
    createdAt: new Date()
  }
  db.insert(favoriteScriptures).values(newItem).run()
  return mapFavoriteRow(newItem)
}

/**
 * Delete a scripture favorite.
 */
export async function deleteFavoriteScripture(id: string): Promise<void> {
  const db = getDb()
  db.delete(favoriteScriptures).where(eq(favoriteScriptures.id, id)).run()
}
