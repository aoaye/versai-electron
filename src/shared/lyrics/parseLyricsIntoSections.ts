import type { ParsedSection, SongSectionType } from '../types'

/**
 * Regex that matches a standalone section marker line, e.g. "[verse]" or "[Chorus]".
 */
const MARKER_RE = /^\[(\w+)\]$/i

const TYPE_MAP: Record<string, SongSectionType> = {
  verse: 'verse',
  chorus: 'chorus',
  bridge: 'bridge',
  tag: 'tag',
  outro: 'outro'
}

export const SECTION_TYPE_LABELS: Record<SongSectionType, string> = {
  verse: 'Verse',
  chorus: 'Chorus',
  bridge: 'Bridge',
  tag: 'Tag',
  outro: 'Outro'
}

export const ARRANGEMENT_CODE: Record<SongSectionType, string> = {
  verse: 'V',
  chorus: 'C',
  bridge: 'B',
  tag: 'T',
  outro: 'O'
}

/**
 * Parse raw lyrics with optional [section] markers into ordered sections.
 * Shared by display slide generation and lyric tracking (VRS-163).
 */
export function parseLyricsIntoSections(lyrics: string): ParsedSection[] {
  if (!lyrics?.trim()) return []

  const normalized = lyrics.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const lines = normalized.split('\n')
  const sections: ParsedSection[] = []
  const typeCounts: Partial<Record<SongSectionType, number>> = {}

  let currentType: SongSectionType | null = null
  let contentLines: string[] = []

  const flushLabeled = (): void => {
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

  const flushUnmarkedIntro = (): void => {
    const content = contentLines.join('\n').trim()
    contentLines = []
    if (!content) return
    sections.push({
      type: 'verse',
      label: '',
      content,
      index: sections.length
    })
  }

  for (const line of lines) {
    const match = line.match(MARKER_RE)
    if (match) {
      if (currentType === null) {
        flushUnmarkedIntro()
      } else {
        flushLabeled()
      }
      const token = match[1].toLowerCase()
      currentType = TYPE_MAP[token] ?? 'verse'
    } else {
      contentLines.push(line)
    }
  }

  if (currentType === null) {
    if (normalized.trim()) {
      return [{ type: 'verse', label: '', content: normalized.trim(), index: 0 }]
    }
    return []
  }

  flushLabeled()
  return sections
}

export function deriveArrangementString(sections: ParsedSection[]): string {
  return sections
    .filter((s) => Boolean(s.label))
    .map((s, i) => `${ARRANGEMENT_CODE[s.type]}${i + 1}`)
    .join(' ')
}

export function stripSectionMarkers(lyrics: string): string {
  return lyrics
    .split('\n')
    .filter((line) => !MARKER_RE.test(line.trim()))
    .join('\n')
}
