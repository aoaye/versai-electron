import type { HydratedCanonicalRef, ScriptureVerseInfo, VerseSegment } from '../../../shared/types'
import { hasCompleteChapterRange } from '../../../shared/retrieval/canonicalRef'
import { normalizeSegments } from '../../../shared/scriptureReference'

// Prepare without publishing a preview, changing the active row or writing project recents.
export async function loadAgendaPassage(
  translationId: string,
  ref: Pick<
    HydratedCanonicalRef,
    'bookNumber' | 'chapter' | 'endChapter' | 'verseStart' | 'verseEnd' | 'bookName'
  >
): Promise<ScriptureVerseInfo[]> {
  const endChapter = ref.endChapter ?? ref.chapter
  const verses: ScriptureVerseInfo[] = []
  for (let chapter = ref.chapter; chapter <= endChapter; chapter += 1) {
    const start = chapter === ref.chapter ? ref.verseStart : 1
    const end = chapter === endChapter ? ref.verseEnd : Number.MAX_SAFE_INTEGER
    const res = await window.api.bible.getVersesByRange(
      translationId,
      ref.bookNumber,
      chapter,
      start,
      end
    )
    if (
      !res.success ||
      !res.data ||
      !hasCompleteChapterRange(res.data, translationId, ref.bookNumber, chapter, start, end)
    )
      return []
    verses.push(...res.data)
  }
  return verses
}

export function passageSegments(
  verses: ScriptureVerseInfo[],
  fallbackName: string
): VerseSegment[] {
  return normalizeSegments(
    verses.map((v) => ({
      bookName: v.bookName || fallbackName,
      bookNumber: v.bookNumber,
      chapter: v.chapter,
      start: v.verse,
      end: v.verse
    }))
  )
}
