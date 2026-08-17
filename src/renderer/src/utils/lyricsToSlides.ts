import { stripSectionMarkers } from './lyricsParser'
import type { ProjectSlide } from '../../../shared/types'

/**
 * Blank-line lyric splitting used by every current song → slides call site.
 * Section markers are stripped; `[Verse]`/`[Chorus]` do not affect boundaries.
 */
export function lyricsToSlides(
  lyrics: string | null | undefined,
  idPrefix: string
): ProjectSlide[] {
  const cleanLyrics = lyrics ? stripSectionMarkers(lyrics) : ''
  const verses = cleanLyrics ? cleanLyrics.split(/\n\s*\n+/) : []
  return verses.map((verse, index) => ({
    id: `${idPrefix}-${index + 1}`,
    text: verse.trim()
  }))
}
