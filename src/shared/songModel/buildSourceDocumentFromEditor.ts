import type { SourceAtom, SourceDocument } from '../structuredGeneration/sourceSpans'
import { buildSourceDocument } from '../structuredGeneration/sourceSpans'
import type { SongEditorDocument } from './editorTypes'
import type { LyricLineRecord, PersistedSongStructure, SongSectionOccurrenceRecord } from './types'

export const SOURCE_SPAN_LINE_PREFIX = 'line:'

export function sourceSpanIdForLine(lineId: string): string {
  return `${SOURCE_SPAN_LINE_PREFIX}${lineId}`
}

export function lineIdFromSourceSpanId(spanId: string): string | null {
  if (spanId.startsWith('repeat:')) {
    const separator = spanId.indexOf(':', 7)
    return separator > 7 ? spanId.slice(separator + 1) : null
  }
  return spanId.startsWith(SOURCE_SPAN_LINE_PREFIX)
    ? spanId.slice(SOURCE_SPAN_LINE_PREFIX.length)
    : null
}

function orderedOccurrences(structure: PersistedSongStructure): SongSectionOccurrenceRecord[] {
  const arrangement =
    structure.arrangements.find((entry) => entry.isDefault) ?? structure.arrangements[0]
  if (arrangement) {
    return arrangement.orderedOccurrenceIds
      .map((id) => structure.occurrences.find((occurrence) => occurrence.id === id))
      .filter((occurrence): occurrence is SongSectionOccurrenceRecord => Boolean(occurrence))
  }
  return [...structure.occurrences].sort((a, b) => a.position - b.position)
}

function linesForDefinition(
  structure: PersistedSongStructure,
  definitionId: string
): LyricLineRecord[] {
  return structure.lines
    .filter((line) => line.definitionId === definitionId)
    .sort((a, b) => a.ordinal - b.ordinal)
}

/** Build a content-conserving source document from the current editor structure. */
export function buildSourceDocumentFromSongEditor(doc: SongEditorDocument): SourceDocument {
  return buildSourceDocumentFromStructure(doc.structure)
}

export function buildSourceDocumentFromStructure(
  structure: PersistedSongStructure
): SourceDocument {
  const atoms: SourceAtom[] = []
  const seen = new Set<string>()
  for (const occurrence of orderedOccurrences(structure)) {
    const lines = linesForDefinition(structure, occurrence.definitionId)
    lines.forEach((line, index) => {
      const suffix = index < lines.length - 1 ? '\n' : ''
      atoms.push({
        id: seen.has(line.id)
          ? `repeat:${encodeURIComponent(occurrence.id)}:${line.id}`
          : sourceSpanIdForLine(line.id),
        text: `${line.displayText}${suffix}`
      })
      seen.add(line.id)
    })
  }
  return buildSourceDocument(atoms)
}

export function buildSourceDocumentFromPastedLyrics(raw: string): SourceDocument {
  const atoms = raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line, index, all) => ({
      id: `paste:${index}`,
      text: index < all.length - 1 ? `${line}\n` : line
    }))
  return buildSourceDocument(atoms)
}

export function songEditorSourceFingerprint(doc: SongEditorDocument): string {
  return buildSourceDocumentFromSongEditor(doc).hash
}

export function structureSourceFingerprint(structure: PersistedSongStructure): string {
  return buildSourceDocumentFromStructure(structure).hash
}
