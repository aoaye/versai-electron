import {
  extractScripturePassageKey,
  type ScripturePassageKey
} from '../../../shared/liveSuggestions/passageHistory'
import type { ProjectSlide, ScriptureVerseInfo } from '../../../shared/types'
import { buildScriptureSlidesFromCurrentSettings } from '../hooks/useAlignedScriptureSlides'
import { applyDoubleClickSlideLive } from './goLiveSequences'
import { useOutputStore } from '../stores/outputStore'
import { usePresentationStore } from '../stores/presentationStore'
import { useServiceFlowStore } from '../stores/serviceFlowStore'
import { useSettingsStore } from '../stores/settingsStore'

export interface FetchedScriptureVerse {
  readonly verse: ScriptureVerseInfo
  readonly referenceLabel: string
}

export function isLiveSongActive(): boolean {
  const flow = useServiceFlowStore.getState()
  if (!flow.liveId) return false
  const liveItem = flow.items.find((item) => item.id === flow.liveId)
  return liveItem?.type === 'song'
}

export async function resolveBookNumber(
  key: ScripturePassageKey,
  translationId: string
): Promise<number | null> {
  if (key.bookNumber) return key.bookNumber
  const api = window.api?.bible
  if (!api?.getBooks) return null
  try {
    const booksRes = await api.getBooks(translationId)
    if (!booksRes.success || !booksRes.data) return null
    const targetName = key.bookKey.toLowerCase()
    const found = booksRes.data.find(
      (b) =>
        b.bookName.trim().toLowerCase() === targetName ||
        (b.bookAbbreviation?.toLowerCase() ?? '') === targetName
    )
    return found?.bookNumber ?? null
  } catch {
    return null
  }
}

export async function fetchVerseByNumber(
  translationId: string,
  bookNumber: number,
  chapter: number,
  verseNumber: number
): Promise<FetchedScriptureVerse | null> {
  if (chapter < 1 || verseNumber < 1) return null
  const api = window.api?.bible
  if (!api?.getVersesByRange) return null
  try {
    const res = await api.getVersesByRange(
      translationId,
      bookNumber,
      chapter,
      verseNumber,
      verseNumber
    )
    if (!res.success || !res.data || res.data.length === 0) return null
    const verse = res.data[0]!
    return {
      verse,
      referenceLabel: `${verse.bookName} ${verse.chapter}:${verse.verse}`
    }
  } catch {
    return null
  }
}

export async function fetchNextVerseForSlide(
  slide: ProjectSlide
): Promise<FetchedScriptureVerse | null> {
  const extracted = extractScripturePassageKey(slide)
  if (!extracted) return null
  const translationId =
    extracted.key.translationId || useSettingsStore.getState().primaryTranslationId
  if (!translationId) return null
  const bookNumber = await resolveBookNumber(extracted.key, translationId)
  if (!bookNumber) return null
  return fetchVerseByNumber(
    translationId,
    bookNumber,
    extracted.key.chapter,
    extracted.key.verseEnd + 1
  )
}

export async function fetchChapterVerseCount(
  translationId: string,
  bookNumber: number,
  chapter: number
): Promise<number | null> {
  if (chapter < 1) return null
  const api = window.api?.bible
  if (!api?.getVersesCount) return null
  try {
    const res = await api.getVersesCount(translationId, bookNumber, chapter)
    if (!res.success || typeof res.data !== 'number' || res.data <= 0) return null
    return res.data
  } catch {
    return null
  }
}

export function isLiveNavigationStillValid(expectedSlideId: string): boolean {
  if (usePresentationStore.getState().liveSlideId !== expectedSlideId) return false
  if (isLiveSongActive()) return false
  const output = useOutputStore.getState()
  if (output.isFrozen || output.outputMode !== 'live') return false
  return true
}

/**
 * Build slides for a single fetched verse and present it live if the operator
 * has not navigated away, frozen, cleared, blacked out, or switched to a song.
 */
export async function presentFetchedVerseIfValid(
  fetched: FetchedScriptureVerse,
  expectedSlideId: string
): Promise<boolean> {
  let nextSlides: ProjectSlide[]
  try {
    nextSlides = await buildScriptureSlidesFromCurrentSettings(
      [fetched.verse],
      fetched.referenceLabel
    )
  } catch {
    return false
  }
  if (nextSlides.length === 0) return false
  if (!isLiveNavigationStillValid(expectedSlideId)) return false
  applyDoubleClickSlideLive(nextSlides, nextSlides[0]!.id, '')
  return true
}
