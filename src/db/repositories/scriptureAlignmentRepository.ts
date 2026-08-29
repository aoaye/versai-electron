import { and, eq } from 'drizzle-orm'
import { getDb } from '../db'
import { mapBibleVerse } from '../mapBibleVerse'
import { bibleTranslations, bibleVerses } from '../schema'
import { resolveAliasLanguageTag } from '../../shared/bookAliasNormalization'
import {
  resolveInTranslation,
  toCanonical,
  type LocalVerseAddress,
  type TranslationResolution
} from './alignmentRepository'
import { getCanonicalVerse } from './canonRepository'
import type { AlignedSecondarySlide, SecondaryVerseStatus } from '../../shared/scriptureAlignment'
import { secondaryStatusFromResolutionKind } from '../../shared/scriptureAlignment'
import type { ScriptureSlideBlock, ScriptureVerseInfo } from '../../shared/types'

const verseSelect = {
  id: bibleVerses.id,
  translationId: bibleVerses.translationId,
  bookNumber: bibleVerses.bookNumber,
  chapter: bibleVerses.chapter,
  verse: bibleVerses.verse,
  text: bibleVerses.text
}

function translationLanguageTag(translationId: string): string {
  const translation = getDb()
    .select({ languageTag: bibleTranslations.languageTag })
    .from(bibleTranslations)
    .where(eq(bibleTranslations.id, translationId))
    .get()
  return resolveAliasLanguageTag(translation?.languageTag)
}

function localFromPrimary(verse: ScriptureVerseInfo): LocalVerseAddress {
  return { bookNumber: verse.bookNumber, chapter: verse.chapter, verse: verse.verse }
}

function canonicalIdForPrimary(translationId: string, local: LocalVerseAddress): string | null {
  const resolution = toCanonical(translationId, local)
  if (!resolution) return null
  if (
    resolution.kind === 'ONE_TO_ONE' ||
    resolution.kind === 'OFFSET' ||
    resolution.kind === 'SPLIT'
  ) {
    return resolution.canonicalVerseId
  }
  return resolution.canonicalSpan.startId
}

function fetchVerseAt(
  translationId: string,
  bookNumber: number,
  chapter: number,
  verse: number
): ScriptureVerseInfo | null {
  const row = getDb()
    .select(verseSelect)
    .from(bibleVerses)
    .where(
      and(
        eq(bibleVerses.translationId, translationId),
        eq(bibleVerses.bookNumber, bookNumber),
        eq(bibleVerses.chapter, chapter),
        eq(bibleVerses.verse, verse)
      )
    )
    .get()
  return row ? mapBibleVerse(row, translationLanguageTag(translationId)) : null
}

function fetchVerseById(bibleVerseId: string): ScriptureVerseInfo | null {
  const row = getDb()
    .select(verseSelect)
    .from(bibleVerses)
    .where(eq(bibleVerses.id, bibleVerseId))
    .get()
  return row ? mapBibleVerse(row, translationLanguageTag(row.translationId)) : null
}

function formatCanonicalSpanReference(bookName: string, startId: string, endId: string): string {
  const start = getCanonicalVerse(startId)
  const end = getCanonicalVerse(endId)
  if (!start || !end) return bookName
  if (start.chapter === end.chapter) {
    if (start.verse === end.verse) {
      return `${bookName} ${start.chapter}:${start.verse}`
    }
    return `${bookName} ${start.chapter}:${start.verse}-${end.verse}`
  }
  return `${bookName} ${start.chapter}:${start.verse}-${end.chapter}:${end.verse}`
}

function perVerseReference(verse: ScriptureVerseInfo): string {
  return `${verse.bookName} ${verse.chapter}:${verse.verse}`
}

function mergedDedupKey(resolution: Extract<TranslationResolution, { kind: 'MERGED' }>): string {
  return [
    resolution.local.bookNumber,
    resolution.local.chapter,
    resolution.local.verse,
    resolution.canonicalSpan.startId,
    resolution.canonicalSpan.endId
  ].join(':')
}

function buildSecondaryBlock(
  secondaryLabel: string,
  text: string,
  reference: string
): ScriptureSlideBlock {
  return {
    label: secondaryLabel,
    reference,
    text
  }
}

function alignOnePrimaryVerse(
  primary: ScriptureVerseInfo,
  secondaryTranslationId: string,
  secondaryLabel: string,
  emittedMergedKeys: Set<string>
): AlignedSecondarySlide {
  const local = localFromPrimary(primary)
  const canonicalId = canonicalIdForPrimary(primary.translationId, local)
  if (!canonicalId) {
    return { status: 'missing' }
  }

  const resolution = resolveInTranslation(canonicalId, secondaryTranslationId)
  const status = secondaryStatusFromResolutionKind(resolution?.kind)

  if (status === 'omitted' || status === 'missing') {
    return { status }
  }

  if (resolution?.kind === 'MERGED') {
    const key = mergedDedupKey(resolution)
    if (emittedMergedKeys.has(key)) {
      return { status: 'merged' }
    }
    emittedMergedKeys.add(key)
    const secondaryVerse = fetchVerseAt(
      secondaryTranslationId,
      resolution.local.bookNumber,
      resolution.local.chapter,
      resolution.local.verse
    )
    if (!secondaryVerse) {
      return { status: 'missing' }
    }
    const reference = formatCanonicalSpanReference(
      primary.bookName,
      resolution.canonicalSpan.startId,
      resolution.canonicalSpan.endId
    )
    return {
      status: 'merged',
      block: buildSecondaryBlock(secondaryLabel, secondaryVerse.text, reference)
    }
  }

  if (resolution?.kind === 'SPLIT') {
    const fragments: string[] = []
    for (const splitLocal of resolution.locals) {
      const row = fetchVerseAt(
        secondaryTranslationId,
        splitLocal.bookNumber,
        splitLocal.chapter,
        splitLocal.verse
      )
      if (row) fragments.push(row.text)
    }
    if (fragments.length === 0) {
      return { status: 'missing' }
    }
    const firstLocal = resolution.locals[0]
    const lastLocal = resolution.locals[resolution.locals.length - 1]
    const reference =
      firstLocal.verse === lastLocal.verse
        ? `${primary.bookName} ${firstLocal.chapter}:${firstLocal.verse}`
        : `${primary.bookName} ${firstLocal.chapter}:${firstLocal.verse}-${lastLocal.verse}`
    return {
      status: 'split',
      block: buildSecondaryBlock(secondaryLabel, fragments.join(' '), reference)
    }
  }

  if (resolution?.kind === 'ONE_TO_ONE') {
    const secondaryVerse = fetchVerseById(resolution.bibleVerseId)
    if (!secondaryVerse) {
      return { status: 'missing' }
    }
    return {
      status: 'aligned',
      block: buildSecondaryBlock(
        secondaryLabel,
        secondaryVerse.text,
        perVerseReference(secondaryVerse)
      )
    }
  }

  if (resolution?.kind === 'OFFSET') {
    const secondaryVerse = fetchVerseAt(
      secondaryTranslationId,
      resolution.local.bookNumber,
      resolution.local.chapter,
      resolution.local.verse
    )
    if (!secondaryVerse) {
      return { status: 'missing' }
    }
    return {
      status: 'aligned',
      block: buildSecondaryBlock(
        secondaryLabel,
        secondaryVerse.text,
        perVerseReference(secondaryVerse)
      )
    }
  }

  return { status: 'missing' }
}

/**
 * Align each primary verse to secondary translation text via VRS-110 canonical resolution.
 */
export function alignSecondaryForPrimaryVerses(
  primaryVerses: ScriptureVerseInfo[],
  secondaryTranslationId: string,
  secondaryLabel: string
): AlignedSecondarySlide[] {
  const emittedMergedKeys = new Set<string>()
  return primaryVerses.map((primary) =>
    alignOnePrimaryVerse(primary, secondaryTranslationId, secondaryLabel, emittedMergedKeys)
  )
}

/** @internal Test helper */
export function alignOnePrimaryVerseForTest(
  primary: ScriptureVerseInfo,
  secondaryTranslationId: string,
  secondaryLabel: string,
  emittedMergedKeys: Set<string> = new Set()
): AlignedSecondarySlide {
  return alignOnePrimaryVerse(primary, secondaryTranslationId, secondaryLabel, emittedMergedKeys)
}

export type { SecondaryVerseStatus }
