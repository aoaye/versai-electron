import { ParsedSection, SongSectionType } from '../../../shared/types'

/**
 * Regex that matches a standalone section marker line, e.g. "[verse]" or "[Chorus]".
 * The capture group returns the raw type token.
 */
const MARKER_RE = /^\[(\w+)\]$/i

/** Maps recognised type tokens to their canonical SongSectionType. */
const TYPE_MAP: Record<string, SongSectionType> = {
  verse: 'verse',
  chorus: 'chorus',
  bridge: 'bridge',
  tag: 'tag',
  outro: 'outro'
}

/** Short codes used for the arrangement string, e.g. "V1 C1 V2". */
const ARRANGEMENT_CODE: Record<SongSectionType, string> = {
  verse: 'V',
  chorus: 'C',
  bridge: 'B',
  tag: 'T',
  outro: 'O'
}

/** Human-readable display names for each section type. */
export const SECTION_TYPE_LABELS: Record<SongSectionType, string> = {
  verse: 'Verse',
  chorus: 'Chorus',
  bridge: 'Bridge',
  tag: 'Tag',
  outro: 'Outro'
}

/**
 * Parse a raw lyrics string (which may contain [bracket] section markers)
 * into an ordered array of ParsedSection objects.
 *
 * Rules:
 * - A line matching `^\[type\]$` (case-insensitive) starts a new section.
 * - Unrecognised `[foo]` tokens fall back to type `verse`.
 * - Content between markers is collected; leading/trailing blank lines trimmed.
 * - If there are no markers at all, the entire text is returned as a single
 *   section of type `verse` (unlabelled — label will be "").
 * - Each recognised type is auto-numbered independently:
 *   first `[verse]` → "Verse 1", second → "Verse 2", etc.
 */
export function parseLyricsIntoSections(lyrics: string): ParsedSection[] {
  if (!lyrics?.trim()) return []

  const lines = lyrics.split('\n')
  const sections: ParsedSection[] = []
  const typeCounts: Partial<Record<SongSectionType, number>> = {}

  let currentType: SongSectionType | null = null
  let contentLines: string[] = []

  const flush = (): void => {
    if (currentType === null) return
    const content = contentLines.join('\n').trim()
    typeCounts[currentType] = (typeCounts[currentType] ?? 0) + 1
    const count = typeCounts[currentType]!
    sections.push({
      type: currentType,
      label: `${SECTION_TYPE_LABELS[currentType]} ${count}`,
      content,
      index: sections.length
    })
    contentLines = []
  }

  for (const line of lines) {
    const match = line.match(MARKER_RE)
    if (match) {
      flush()
      const token = match[1].toLowerCase()
      currentType = TYPE_MAP[token] ?? 'verse'
    } else {
      if (currentType !== null) {
        contentLines.push(line)
      }
      // Lines before the first marker are ignored (no implicit section)
    }
  }

  flush()

  // If no markers found, treat the whole text as an unmarked block
  if (sections.length === 0 && lyrics.trim()) {
    return [{ type: 'verse', label: '', content: lyrics.trim(), index: 0 }]
  }

  return sections
}

/**
 * Derive a compact arrangement string from an ordered section list.
 * Example: [Verse 1, Chorus 1, Verse 2, Chorus 1] → "V1 C1 V2 C2"
 * Note: numbering here reflects parse order, not re-use of identical sections.
 */
export function deriveArrangementString(sections: ParsedSection[]): string {
  return sections.map((s) => `${ARRANGEMENT_CODE[s.type]}${s.index + 1}`).join(' ')
}

/**
 * Remove all [bracket] section marker lines from a lyrics string.
 * Used when generating presentation slides so markers don't appear on screen.
 */
export function stripSectionMarkers(lyrics: string): string {
  return lyrics
    .split('\n')
    .filter((line) => !MARKER_RE.test(line.trim()))
    .join('\n')
}
