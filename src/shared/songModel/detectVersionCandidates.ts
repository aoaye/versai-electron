import { hashStringFnv1a } from '../textMeasurement/generatedPageHash'
import { normalizeLyricMatchingText } from '../lyricTracking/normalizeLyricLine'
import { buildFindingKey, type VersionSuggestionFinding } from './anomalyReviewTypes'
import { structureSourceFingerprint } from './buildSourceDocumentFromEditor'
import type { PersistedSongStructure } from './types'

export interface VersionCandidateLibraryEntry {
  songId: string
  title: string
  latestVersionId: string | null
  structureFingerprint: string
  flatLyricsFingerprint: string
}

function flatLyricsFingerprint(structure: PersistedSongStructure): string {
  const text = structure.lines
    .map((line) => normalizeLyricMatchingText(line.displayText))
    .join('\n')
  return hashStringFnv1a(text)
}

export function buildVersionCandidateLibraryEntry(
  songId: string,
  title: string,
  structure: PersistedSongStructure,
  latestVersionId: string | null
): VersionCandidateLibraryEntry {
  return {
    songId,
    title,
    latestVersionId,
    structureFingerprint: structureSourceFingerprint(structure),
    flatLyricsFingerprint: flatLyricsFingerprint(structure)
  }
}

export function detectVersionCandidates(
  structure: PersistedSongStructure,
  songId: string,
  library: VersionCandidateLibraryEntry[]
): VersionSuggestionFinding[] {
  const selfFingerprint = structureSourceFingerprint(structure)
  const selfFlat = flatLyricsFingerprint(structure)
  const suggestions: VersionSuggestionFinding[] = []

  for (const entry of library) {
    if (entry.songId === songId) continue
    const exactStructure = entry.structureFingerprint === selfFingerprint
    const exactLyrics = entry.flatLyricsFingerprint === selfFlat
    if (!exactStructure && !exactLyrics) continue

    const kind =
      exactStructure || exactLyrics ? 'review_as_duplicate' : 'compare_as_alternate_version'
    suggestions.push({
      findingKey: buildFindingKey({
        code: kind,
        sourceSpanIds: [],
        comparedSongId: entry.songId,
        comparedVersionId: entry.latestVersionId
      }),
      kind,
      severity: exactStructure ? 'warning' : 'info',
      title: exactStructure ? 'Possible duplicate import' : 'Possible alternate version',
      explanation: exactStructure
        ? `"${entry.title}" has identical canonical structure. Review before keeping both.`
        : `"${entry.title}" has matching lyric text with a different arrangement. Compare versions manually.`,
      evidence: {
        songId,
        songVersionId: structure.version.id,
        sourceSpanIds: []
      },
      comparedSongId: entry.songId,
      comparedSongTitle: entry.title,
      comparedVersionId: entry.latestVersionId,
      matchScore: exactStructure ? 1 : 0.85
    })
  }

  return suggestions.sort((a, b) => (b.matchScore ?? 0) - (a.matchScore ?? 0))
}
