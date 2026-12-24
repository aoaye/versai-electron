import { DEFAULT_BOOK_NAMES } from '../../../shared/englishBookNames'
import { extractScripturePassageKey } from '../../../shared/liveSuggestions/passageHistory'
import {
  migrateScriptureProjectItem,
  normalizeSegments,
  parseReference,
  resolveBookFromCatalog
} from '../../../shared/scriptureReference'
import type {
  ProjectItem,
  ProjectSlide,
  ScriptureBookInfo,
  ScriptureSelection,
  VerseSegment
} from '../../../shared/types'

const english = DEFAULT_BOOK_NAMES.map((bookName, index) => ({ bookNumber: index + 1, bookName }))

export function agendaScriptureSelection(
  item: ProjectItem,
  slides: ProjectSlide[],
  books: ScriptureBookInfo[],
  primary: string | null
): ScriptureSelection | null {
  if (item.type !== 'scripture') return null
  const stored = migrateScriptureProjectItem(item).scriptureSelection
  if (
    Array.isArray(stored?.segments) &&
    stored.segments.length &&
    stored.segments.every(
      (s) =>
        s &&
        typeof s.bookName === 'string' &&
        s.bookName.trim() &&
        s.bookNumber > 0 &&
        normalizeSegments([s]).length
    )
  ) {
    const saved = { ...stored, translationId: stored.translationId || primary || '' }
    // Older suggestion inserts sometimes copied the open viewer instead of the card.
    if (!slides[0]?.scripture?.suggestionId) return saved
    const recovered = selectionFromSlides(slides, books, primary)
    const first = recovered?.segments[0]
    const start = stored.segments[0]
    if (!first || !recovered) return saved
    const cross = slides[0].scripture.primary?.reference?.match(/:\d+\s*[-–—]\s*(\d+):(\d+)$/)
    const end = stored.segments.at(-1)!
    const last = recovered.segments.at(-1)!
    if (
      first.bookNumber !== start.bookNumber ||
      first.chapter !== start.chapter ||
      first.start !== start.start ||
      end.chapter !== (cross ? Number(cross[1]) : last.chapter) ||
      end.end !== (cross ? Number(cross[2]) : last.end)
    )
      return recovered
    return saved
  }
  return selectionFromSlides(slides, books, primary)
}

function selectionFromSlides(
  slides: ProjectSlide[],
  books: ScriptureBookInfo[],
  primary: string | null
): ScriptureSelection | null {
  const segments: VerseSegment[] = []
  let translationId: string | undefined
  for (const slide of slides) {
    const ref = slide.scripture?.primary?.reference
    if (typeof ref !== 'string' || !ref.trim()) return null
    const key = extractScripturePassageKey(slide)?.key
    translationId ??= key?.translationId
    // Continuous legacy labels lack chapter lengths. Restore the verified
    // starting verse while preserving the original full passage slides.
    const normalized = ref.replace(/[–—]/g, '-')
    const cross = normalized.match(/^(.+?\s+(\d+):\d+)\s*-\s*(\d+):[1-9]\d*$/)
    if (cross && Number(cross[3]) <= Number(cross[2])) return null
    const parsed = parseReference(
      cross?.[1] ?? normalized,
      (part) =>
        resolveBookFromCatalog(part, books) ??
        resolveBookFromCatalog(part, english) ??
        (key?.bookNumber ? { bookNumber: key.bookNumber, bookName: part } : null)
    )
    if (!parsed?.length) return null
    segments.push(...parsed)
  }
  return segments.length
    ? { translationId: translationId || primary || '', segments: normalizeSegments(segments) }
    : null
}
