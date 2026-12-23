import { isScriptureSlide } from '../scriptureSlide'
import type { ProjectSlide } from '../types'

export const DEFAULT_MAX_PASSAGE_HISTORY = 20

export interface ScripturePassageKey {
  /** Normalized book key for chapter-collapse (e.g. "1 kings" or "book-11"). */
  readonly bookKey: string
  readonly chapter: number
  readonly verseStart: number
  readonly verseEnd: number
  readonly translationId?: string
  readonly bookNumber?: number
}

export interface PassageHistoryEntry {
  /** Chapter-collapse key: `${bookKey}:${chapter}`. */
  readonly id: string
  readonly referenceLabel: string
  readonly passageKey: ScripturePassageKey
  readonly slides: readonly ProjectSlide[]
  readonly activeSlideId: string
  readonly updatedAtMs: number
}

export interface PassageHistoryState {
  readonly entries: readonly PassageHistoryEntry[]
  readonly maxEntries: number
}

export function createPassageHistoryState(
  maxEntries = DEFAULT_MAX_PASSAGE_HISTORY
): PassageHistoryState {
  return { entries: [], maxEntries: Math.max(2, maxEntries) }
}

const SLIDE_ID_CONTINUOUS_RANGE_RE =
  /^scripture-(.+)-(\d+)-(\d+)-(\d+)-(\d+)(?:_[\d-]+)*-continuous(?:-p\d+)?$/
const SLIDE_ID_SINGLE_RE = /^scripture-(.+)-(\d+)-(\d+)-(\d+)(?:_[\d-]+)*(?:-continuous|-p\d+)*$/
const REFERENCE_RE =
  /^((?:[1-3]\s+)?\p{L}[\p{L}\s.'’-]*?)\s+(\d+)(?::(\d+)(?:\s*[-–—]\s*(\d+))?(?:\s*,\s*\d+(?:\s*[-–—]\s*\d+)?)*)?$/u

function normalizeBookKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\u2019|\u2018/g, "'")
    .replace(/\s+/g, ' ')
}

function parseReferenceText(reference: string): {
  bookName: string
  chapter: number
  verseStart: number
  verseEnd: number
} | null {
  const trimmed = reference.trim()
  const match = REFERENCE_RE.exec(trimmed)
  if (!match) return null
  const bookName = match[1]!.trim()
  const chapter = Number(match[2])
  const verseStart = match[3] ? Number(match[3]) : 1
  const verseEnd = match[4] ? Number(match[4]) : verseStart
  if (!bookName || !Number.isFinite(chapter) || chapter <= 0) return null
  if (!Number.isFinite(verseStart) || verseStart <= 0) return null
  return {
    bookName,
    chapter,
    verseStart,
    verseEnd: Number.isFinite(verseEnd) && verseEnd >= verseStart ? verseEnd : verseStart
  }
}

/**
 * Extract chapter-collapse key and readable citation label from a live scripture slide.
 * Supports canonical `scripture-<translation>-<bookNumber>-<chapter>-<verse>` IDs
 * (including `-pN` pages and `-continuous` ranges) as well as fallback reference parsing.
 */
export function extractScripturePassageKey(slide: ProjectSlide | null | undefined): {
  key: ScripturePassageKey
  referenceLabel: string
} | null {
  if (!slide || !isScriptureSlide(slide)) return null
  const refRaw = slide.scripture?.primary.reference?.trim() ?? ''
  const parsedRef = refRaw ? parseReferenceText(refRaw) : null
  const idMatch = SLIDE_ID_CONTINUOUS_RANGE_RE.exec(slide.id) ?? SLIDE_ID_SINGLE_RE.exec(slide.id)

  if (parsedRef) {
    // The title of a whole chapter can omit the verse bounds. Continuous
    // slide IDs retain the selected interval, including paginated slides.
    const chapterRange =
      !refRaw.includes(':') && idMatch?.[5] && Number(idMatch[3]) === parsedRef.chapter
    const translationId = idMatch?.[1]
    const bookNumber = idMatch ? Number(idMatch[2]) : undefined
    return {
      key: {
        bookKey: normalizeBookKey(parsedRef.bookName),
        chapter: parsedRef.chapter,
        verseStart: chapterRange ? Number(idMatch[4]) : parsedRef.verseStart,
        verseEnd: chapterRange ? Number(idMatch[5]) : parsedRef.verseEnd,
        ...(translationId ? { translationId } : {}),
        ...(bookNumber && Number.isFinite(bookNumber) ? { bookNumber } : {})
      },
      referenceLabel: refRaw
    }
  }

  if (idMatch) {
    const translationId = idMatch[1]!
    const bookNumber = Number(idMatch[2])
    const chapter = Number(idMatch[3])
    const verseStart = Number(idMatch[4])
    const verseEnd = idMatch[5] ? Number(idMatch[5]) : verseStart
    if (
      !Number.isFinite(bookNumber) ||
      bookNumber <= 0 ||
      !Number.isFinite(chapter) ||
      chapter <= 0 ||
      !Number.isFinite(verseStart) ||
      verseStart <= 0
    ) {
      return null
    }
    const label =
      refRaw ||
      (verseEnd > verseStart
        ? `Book ${bookNumber} ${chapter}:${verseStart}-${verseEnd}`
        : `Book ${bookNumber} ${chapter}:${verseStart}`)
    return {
      key: {
        bookKey: `book-${bookNumber}`,
        chapter,
        verseStart,
        verseEnd: verseEnd >= verseStart ? verseEnd : verseStart,
        translationId,
        bookNumber
      },
      referenceLabel: label
    }
  }

  return null
}

export function passageChapterId(key: Pick<ScripturePassageKey, 'bookKey' | 'chapter'>): string {
  return `${key.bookKey}:${key.chapter}`
}

/**
 * Push a live scripture presentation into the bounded history stack.
 * Same-book, same-chapter updates collapse into the top entry in place.
 * Cross-chapter or cross-book jumps push a new entry (evicting the oldest past `maxEntries`).
 */
export function pushPassageHistory(
  state: PassageHistoryState,
  entry: Omit<PassageHistoryEntry, 'id'>
): PassageHistoryState {
  const id = passageChapterId(entry.passageKey)
  const fullEntry: PassageHistoryEntry = {
    ...entry,
    id,
    slides: [...entry.slides]
  }
  const top = state.entries[state.entries.length - 1]
  if (top && top.id === id) {
    const next = state.entries.slice(0, -1)
    next.push(fullEntry)
    return { ...state, entries: next }
  }

  // Promote existing entry only if it's not already the top so bounce-back stays clean.
  const next = [...state.entries, fullEntry]
  const trimmed = next.length > state.maxEntries ? next.slice(next.length - state.maxEntries) : next
  return { ...state, entries: trimmed }
}

/**
 * Return the passage that clicking "Back" should restore.
 * - If a scripture slide matching the top entry is live, returns `entries[entries.length - 2]`.
 * - If a non-scripture slide (or different chapter) is live, returns the most recent scripture (`entries[entries.length - 1]`).
 */
export function peekPreviousPassage(
  state: PassageHistoryState,
  currentLiveChapterId?: string | null
): PassageHistoryEntry | null {
  const len = state.entries.length
  if (len === 0) return null
  const top = state.entries[len - 1]!
  if (currentLiveChapterId && currentLiveChapterId === top.id) {
    return len >= 2 ? state.entries[len - 2]! : null
  }
  return currentLiveChapterId === undefined ? (len >= 2 ? state.entries[len - 2]! : null) : top
}

/**
 * Swap the previous passage onto the top of the stack while keeping the just-departed
 * passage immediately below it so operators can bounce back and forth cleanly.
 */
export function goBackPassageHistory(
  state: PassageHistoryState,
  currentLiveChapterId?: string | null
): {
  nextState: PassageHistoryState
  target: PassageHistoryEntry | null
} {
  const target = peekPreviousPassage(state, currentLiveChapterId)
  if (!target) return { nextState: state, target: null }

  const len = state.entries.length
  const top = state.entries[len - 1]!
  // Returning to the top scripture from a non-scripture/cleared state (or when target IS top)
  // must preserve the existing stack intact without duplicating `top`.
  if (
    target.id === top.id ||
    (currentLiveChapterId !== undefined && currentLiveChapterId !== top.id)
  ) {
    return { nextState: state, target }
  }
  if (len < 2) {
    return { nextState: state, target }
  }

  const next = state.entries.slice(0, -2)
  next.push(top, target)
  return { nextState: { ...state, entries: next }, target }
}
