import { and, eq } from 'drizzle-orm'
import { getDb } from '../db'
import { bibleVerses } from '../schema'
import { toCanonical, type LocalVerseAddress } from './alignmentRepository'
import { getCanonicalVerse } from './canonRepository'
import { normalizeSegments } from '../../shared/scriptureReference'
import type { CanonicalRef, ScriptureSelection, VerseSegment } from '../../shared/types'

export interface ToCanonicalSpansOptions {
  onUnresolved?: (segment: VerseSegment, local: LocalVerseAddress) => void
}

function chapterVerseCount(translationId: string, bookNumber: number, chapter: number): number {
  const db = getDb()
  return db
    .select({ verse: bibleVerses.verse })
    .from(bibleVerses)
    .where(
      and(
        eq(bibleVerses.translationId, translationId),
        eq(bibleVerses.bookNumber, bookNumber),
        eq(bibleVerses.chapter, chapter)
      )
    )
    .all().length
}

function isWholeChapter(segment: VerseSegment): boolean {
  return segment.start === undefined && segment.end === undefined
}

async function expandSegmentToLocalVerses(
  segment: VerseSegment,
  translationId: string
): Promise<LocalVerseAddress[]> {
  const addresses: LocalVerseAddress[] = []
  if (isWholeChapter(segment)) {
    const count = chapterVerseCount(translationId, segment.bookNumber, segment.chapter)
    for (let verse = 1; verse <= count; verse += 1) {
      addresses.push({ bookNumber: segment.bookNumber, chapter: segment.chapter, verse })
    }
    return addresses
  }
  const start = segment.start ?? 1
  const end = segment.end ?? start
  for (let verse = start; verse <= end; verse += 1) {
    addresses.push({ bookNumber: segment.bookNumber, chapter: segment.chapter, verse })
  }
  return addresses
}

function collapseConsecutiveIds(ids: readonly string[]): CanonicalRef[] {
  if (ids.length === 0) return []
  const refs: CanonicalRef[] = []
  let runStart = ids[0]
  let runEnd = ids[0]

  const pushRun = (): void => {
    refs.push(
      runStart === runEnd ? { canonicalVerseId: runStart } : { startId: runStart, endId: runEnd }
    )
  }

  for (let i = 1; i < ids.length; i += 1) {
    const prev = getCanonicalVerse(runEnd)
    const curr = getCanonicalVerse(ids[i])
    if (prev && curr && curr.ordinal === prev.ordinal + 1) {
      runEnd = ids[i]
      continue
    }
    pushRun()
    runStart = ids[i]
    runEnd = ids[i]
  }
  pushRun()
  return refs
}

function skipMergedLocals(
  translationId: string,
  locals: readonly LocalVerseAddress[],
  startIndex: number,
  span: { startId: string; endId: string }
): number {
  let index = startIndex + 1
  while (index < locals.length) {
    const resolution = toCanonical(translationId, locals[index])
    if (
      resolution?.kind === 'MERGED' &&
      resolution.canonicalSpan.startId === span.startId &&
      resolution.canonicalSpan.endId === span.endId
    ) {
      index += 1
      continue
    }
    break
  }
  return index
}

function skipSplitLocals(
  translationId: string,
  locals: readonly LocalVerseAddress[],
  startIndex: number,
  canonicalVerseId: string
): number {
  let index = startIndex + 1
  while (index < locals.length) {
    const resolution = toCanonical(translationId, locals[index])
    if (resolution?.kind === 'SPLIT' && resolution.canonicalVerseId === canonicalVerseId) {
      index += 1
      continue
    }
    break
  }
  return index
}

/** Expand operator segments to ordered canonical refs via VRS-110 alignment. */
export async function toCanonicalSpans(
  selection: ScriptureSelection,
  options?: ToCanonicalSpansOptions
): Promise<CanonicalRef[]> {
  const output: CanonicalRef[] = []
  const segments = normalizeSegments(selection.segments)

  for (const segment of segments) {
    const locals = await expandSegmentToLocalVerses(segment, selection.translationId)
    const scalarIds: string[] = []
    let index = 0

    while (index < locals.length) {
      const local = locals[index]
      const resolution = toCanonical(selection.translationId, local)
      if (!resolution) {
        options?.onUnresolved?.(segment, local)
        index += 1
        continue
      }

      if (resolution.kind === 'ONE_TO_ONE' || resolution.kind === 'OFFSET') {
        scalarIds.push(resolution.canonicalVerseId)
        index += 1
        continue
      }

      if (scalarIds.length > 0) {
        output.push(...collapseConsecutiveIds(scalarIds))
        scalarIds.length = 0
      }

      if (resolution.kind === 'MERGED') {
        output.push({
          startId: resolution.canonicalSpan.startId,
          endId: resolution.canonicalSpan.endId
        })
        index = skipMergedLocals(selection.translationId, locals, index, resolution.canonicalSpan)
        continue
      }

      output.push({ canonicalVerseId: resolution.canonicalVerseId })
      index = skipSplitLocals(selection.translationId, locals, index, resolution.canonicalVerseId)
    }

    if (scalarIds.length > 0) {
      output.push(...collapseConsecutiveIds(scalarIds))
    }
  }

  return output
}
