import type { ParsedSection, ProjectSlide, SongSectionType } from '../types'
import type { DisplayTemplateSplitRules } from '../displayTemplates/types'
import { hashStringFnv1a } from '../textMeasurement/generatedPageHash'
import { normalizeLyricMatchingText } from './normalizeLyricLine'
import { splitSectionIntoSlideChunks } from './sectionSlideChunks'
import type {
  LyricLine,
  LyricLogicalSlideMap,
  LyricSectionDefinition,
  LyricSectionOccurrence
} from './types'

function definitionContentHash(type: SongSectionType, content: string): string {
  return hashStringFnv1a(`${type}\0${normalizeLyricMatchingText(content)}`)
}

function buildDefinitionId(
  songId: string,
  revision: string,
  type: SongSectionType,
  contentHash: string
): string {
  return `${songId}:${revision}:def:${type}:${contentHash}`
}

function buildOccurrenceId(songId: string, revision: string, parseIndex: number): string {
  return `${songId}:${revision}:occ:${parseIndex}`
}

function buildLineId(occurrenceId: string, lineIndex: number): string {
  return `${occurrenceId}:L${lineIndex}`
}

export interface LyricStructureBuildResult {
  sectionDefinitions: LyricSectionDefinition[]
  occurrences: LyricSectionOccurrence[]
  linesById: Record<string, LyricLine>
  definitionsById: Record<string, LyricSectionDefinition>
  occurrencesById: Record<string, LyricSectionOccurrence>
  logicalSlideMaps: LyricLogicalSlideMap[]
  slides: ProjectSlide[]
}

export interface BuildLyricStructureInput {
  lyrics: string
  idPrefix: string
  songId: string
  sourceRevision: string
  sections: ParsedSection[]
  splitRules?: DisplayTemplateSplitRules | null
  languageTag?: string | null
}

/**
 * Single parse pass: section occurrences, line identities, logical slides, and maps.
 */
export function buildLyricStructure(input: BuildLyricStructureInput): LyricStructureBuildResult {
  const { idPrefix, songId, sourceRevision, sections, splitRules, languageTag } = input

  const sectionDefinitions: LyricSectionDefinition[] = []
  const definitionsById: Record<string, LyricSectionDefinition> = {}
  const occurrences: LyricSectionOccurrence[] = []
  const occurrencesById: Record<string, LyricSectionOccurrence> = {}
  const linesById: Record<string, LyricLine> = {}
  const logicalSlideMaps: LyricLogicalSlideMap[] = []
  const slides: ProjectSlide[] = []

  const typeOccurrenceCounts: Partial<Record<SongSectionType, number>> = {}
  let slideIndex = 0

  for (const section of sections) {
    if (!section.content.trim()) continue

    const contentHash = definitionContentHash(section.type, section.content)
    const definitionId = buildDefinitionId(songId, sourceRevision, section.type, contentHash)

    let definition = definitionsById[definitionId]
    if (!definition) {
      definition = {
        id: definitionId,
        type: section.type,
        label: section.label,
        normalizedContentHash: contentHash,
        lineIds: []
      }
      definitionsById[definitionId] = definition
      sectionDefinitions.push(definition)
    }

    typeOccurrenceCounts[section.type] = (typeOccurrenceCounts[section.type] ?? 0) + 1
    const occurrenceIndex = typeOccurrenceCounts[section.type]!
    const occurrenceId = buildOccurrenceId(songId, sourceRevision, section.index)

    const contentLines = section.content.split('\n')
    const occurrenceLineIds: string[] = []
    for (let lineIndex = 0; lineIndex < contentLines.length; lineIndex += 1) {
      const displayText = contentLines[lineIndex] ?? ''
      const lineId = buildLineId(occurrenceId, lineIndex)
      const line: LyricLine = {
        id: lineId,
        definitionId,
        occurrenceId,
        occurrenceLineIndex: lineIndex,
        displayText,
        matchingText: normalizeLyricMatchingText(displayText)
      }
      linesById[lineId] = line
      occurrenceLineIds.push(lineId)
      if (!definition.lineIds.includes(lineId)) {
        definition.lineIds.push(lineId)
      }
    }

    const occurrence: LyricSectionOccurrence = {
      id: occurrenceId,
      definitionId,
      parseIndex: section.index,
      occurrenceIndex,
      type: section.type,
      label: section.label
    }
    occurrences.push(occurrence)
    occurrencesById[occurrenceId] = occurrence

    const chunks = splitSectionIntoSlideChunks(section, splitRules, languageTag)
    for (const chunk of chunks) {
      slideIndex += 1
      const slideId = `${idPrefix}-${slideIndex}`
      const slide: ProjectSlide = {
        id: slideId,
        text: chunk.text
      }
      if (section.label) {
        slide.roleContent = { body: chunk.text, section: section.label }
      }
      slides.push(slide)

      const lineIds = occurrenceLineIds.slice(chunk.lineStart, chunk.lineEnd + 1)
      logicalSlideMaps.push({ slideId, occurrenceId, lineIds })
    }
  }

  for (let i = 0; i < occurrences.length; i += 1) {
    if (i > 0) occurrences[i]!.previousOccurrenceId = occurrences[i - 1]!.id
    if (i < occurrences.length - 1) occurrences[i]!.nextOccurrenceId = occurrences[i + 1]!.id
  }

  return {
    sectionDefinitions,
    occurrences,
    linesById,
    definitionsById,
    occurrencesById,
    logicalSlideMaps,
    slides
  }
}

export function buildEmptyLyricStructure(): Omit<
  LyricStructureBuildResult,
  'logicalSlideMaps' | 'slides'
> & {
  logicalSlideMaps: LyricLogicalSlideMap[]
  slides: ProjectSlide[]
} {
  return {
    sectionDefinitions: [],
    occurrences: [],
    linesById: {},
    definitionsById: {},
    occurrencesById: {},
    logicalSlideMaps: [],
    slides: []
  }
}
