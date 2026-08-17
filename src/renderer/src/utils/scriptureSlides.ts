import type { ScriptureVerseInfo } from '../../../shared/types'

export interface ScriptureSlide {
  id: string
  text: string
}

export interface BuildScriptureSlidesOptions {
  layout: 'per-verse' | 'continuous'
  versionSuffix: string
  rangeStart: number
  rangeEnd: number
}

/**
 * Complete scripture → slides conversion (ScriptureViewer / ScriptureLibraryBrowser).
 * Per-verse body uses `translationId`; only the continuous layout uses `versionSuffix`
 * in the slide text.
 */
export function buildScriptureSlides(
  verses: ScriptureVerseInfo[],
  options: BuildScriptureSlidesOptions
): ScriptureSlide[] {
  if (verses.length === 0) return []

  if (options.layout === 'continuous') {
    const first = verses[0]
    const combinedText = verses.map((v) => `[${v.verse}] ${v.text}`).join(' ')
    const rangeText =
      verses.length > 1
        ? `${first.bookName} ${first.chapter}:${options.rangeStart}-${options.rangeEnd}`
        : `${first.bookName} ${first.chapter}:${options.rangeStart}`
    return [
      {
        id: `scripture-${first.translationId}-${first.bookNumber}-${first.chapter}-${options.rangeStart}-${options.rangeEnd}-continuous`,
        text: `${rangeText} (${options.versionSuffix})\n\n${combinedText}`
      }
    ]
  }

  return verses.map((v) => ({
    id: `scripture-${v.translationId}-${v.bookNumber}-${v.chapter}-${v.verse}`,
    text: `${v.bookName} ${v.chapter}:${v.verse} (${v.translationId})\n\n${v.text}`
  }))
}

/**
 * Drifted SongLibraryBrowser copy: per-verse only, ignores `scriptureVerseLayout`.
 * VRS-093 deletes this export and points the call site at `buildScriptureSlides`.
 */
export function buildScriptureSlidesFromSongLibrary(
  verses: ScriptureVerseInfo[]
): ScriptureSlide[] {
  return verses.map((v) => ({
    id: `scripture-${v.translationId}-${v.bookNumber}-${v.chapter}-${v.verse}`,
    text: `${v.bookName} ${v.chapter}:${v.verse} (${v.translationId})\n\n${v.text}`
  }))
}
