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
    const recovered = selectionFromSlides(slides, books, saved.translationId)
    if (!recovered?.segments.length) return saved
    const cross = slides[0].scripture.primary?.reference?.match(/:(\d+)\s*[-–—]\s*(\d+):(\d+)$/)
    const ranges = normalizeSegments(stored.segments)
    const first = recovered.segments[0]!
    // Only the endpoints are available for a continuous cross-chapter label.
    // Keep saved chapter lengths when the ranges form one uninterrupted span.
    if (cross) {
      if (
        ranges.length !== Number(cross[2]) - first.chapter + 1 ||
        ranges.some(
          (range, i) =>
            range.bookNumber !== first.bookNumber ||
            range.chapter !== first.chapter + i ||
            range.start !== (i ? 1 : first.start)
        ) ||
        ranges.at(-1)?.end !== Number(cross[3])
      )
        return recovered
    } else if (
      ranges.length !== recovered.segments.length ||
      ranges.some((range, i) => {
        const expected = recovered.segments[i]!
        return (
          range.bookNumber !== expected.bookNumber ||
          range.chapter !== expected.chapter ||
          range.start !== expected.start ||
          range.end !== expected.end
        )
      })
    )
      return recovered
    return { ...saved, translationId: recovered.translationId, segments: ranges }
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
    // Older custom templates kept only the generated citation and body.
    // The parenthesized display label is not necessarily a translation ID.
    const header =
      !slide.scripture && typeof slide.text === 'string'
        ? /^([^\r\n]+? \d+:\d+[\d:,; –—-]*) \([^\r\n]+\)\r?\n\r?\n(?=\s*\S)/.exec(slide.text)
        : null
    const ref = slide.scripture?.primary?.reference ?? header?.[1]
    if (typeof ref !== 'string' || !ref.trim()) return null
    const key = extractScripturePassageKey(slide)?.key
    translationId ??= key?.translationId
    // Continuous legacy labels lack chapter lengths. Restore the verified
    // starting verse while preserving the original full passage slides.
    const normalized = ref.replace(/[–—]/g, '-')
    const cross = normalized.match(/^(.+?\s+(\d+):\d+)\s*-\s*(\d+):[1-9]\d*$/)
    if (cross && Number(cross[3]) <= Number(cross[2])) return null
    if (header) {
      const name = normalized.match(/^(.+?) \d+:/)?.[1]?.toLowerCase()
      if (![...books, ...english].some((book) => book.bookName.toLowerCase() === name)) return null
    }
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
