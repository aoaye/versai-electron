import type { ProjectSlide } from '../types'
import type {
  BuildLyricTrackingDocumentInput,
  LyricLogicalSlideMap,
  LyricTrackingDocument,
  LyricTrackingSlide
} from './types'
import { LYRIC_TRACKING_DOCUMENT_VERSION } from './types'
import { parseLyricsIntoSections } from '../lyrics/parseLyricsIntoSections'
import { computeLyricSourceRevision } from './sourceRevision'
import {
  buildEmptyLyricStructure,
  buildLyricStructure,
  type LyricStructureBuildResult
} from './buildLyricStructure'

function lineIdsForPageText(
  logicalLineIds: string[],
  linesById: LyricStructureBuildResult['linesById'],
  pageText: string
): string[] {
  const pageLines = pageText.split('\n')
  if (pageLines.length === 0 || logicalLineIds.length === 0) return []

  const logicalTexts = logicalLineIds.map((id) => linesById[id]?.displayText ?? '')
  for (let start = 0; start <= logicalTexts.length - pageLines.length; start += 1) {
    let matched = true
    for (let i = 0; i < pageLines.length; i += 1) {
      if (logicalTexts[start + i] !== pageLines[i]) {
        matched = false
        break
      }
    }
    if (matched) {
      return logicalLineIds.slice(start, start + pageLines.length)
    }
  }
  if (pageLines.length === 1 && logicalLineIds.length === 1) {
    return logicalLineIds
  }
  return logicalLineIds
}

function mapFinalSlides(
  structure: LyricStructureBuildResult,
  logicalSlideMaps: LyricLogicalSlideMap[],
  finalSlides: ProjectSlide[]
): LyricTrackingSlide[] {
  const logicalById = new Map(logicalSlideMaps.map((m) => [m.slideId, m]))
  const trackingSlides: LyricTrackingSlide[] = []
  const pageGroups = new Map<string, ProjectSlide[]>()
  for (const slide of finalSlides) {
    const sourceId = slide.sourceSlideId ?? slide.id
    const group = pageGroups.get(sourceId)
    if (group) group.push(slide)
    else pageGroups.set(sourceId, [slide])
  }

  // Copied plans can retain the original slide IDs under a new Agenda item.
  // Only reconcile a completely foreign deck when every page group agrees
  // with the corresponding lyrics. Position disambiguates repeated choruses.
  if (
    pageGroups.size === logicalSlideMaps.length &&
    ![...pageGroups.keys()].some((id) => logicalById.has(id))
  ) {
    const groups = [...pageGroups.entries()]
    if (
      groups.every(([, pages], index) => {
        const expected = logicalSlideMaps[index].lineIds
          .map((id) => structure.linesById[id]?.displayText)
          .join('\n')
        return expected.trim() && pages.map((page) => page.text).join('\n') === expected
      })
    ) {
      groups.forEach(([id], index) => logicalById.set(id, logicalSlideMaps[index]))
    }
  }

  // A complete pagination gives the exact occurrence of repeated lines. Text
  // search alone assigns identical pages to the first occurrence in a section.
  const partition = new Map<string, string[]>()
  for (const [sourceId, group] of pageGroups) {
    const logical = logicalById.get(sourceId)
    if (!logical || group.length < 2) continue
    const ordered = group.every((page) => page.pageIndex != null)
      ? [...group].sort((a, b) => a.pageIndex! - b.pageIndex!)
      : group
    const pages = ordered.map((page) => (page.text ?? '').split('\n'))
    const text = pages.flat()
    if (
      text.length !== logical.lineIds.length ||
      !text.every((line, i) => line === structure.linesById[logical.lineIds[i]!]?.displayText)
    )
      continue
    let offset = 0
    for (const [i, page] of ordered.entries()) {
      const end = offset + pages[i]!.length
      partition.set(page.id, logical.lineIds.slice(offset, end))
      offset = end
    }
  }

  for (const slide of finalSlides) {
    const sourceId = slide.sourceSlideId ?? slide.id
    const logical = logicalById.get(sourceId)
    if (!logical) continue

    const lineIds =
      partition.get(slide.id) ??
      lineIdsForPageText(logical.lineIds, structure.linesById, slide.text ?? '')
    trackingSlides.push({
      slideId: slide.id,
      sourceSlideId: slide.sourceSlideId,
      occurrenceId: logical.occurrenceId,
      lineIds,
      pageIndex: slide.pageIndex,
      pageCount: slide.pageCount
    })
  }

  if (trackingSlides.length === 0 && finalSlides.length > 0) {
    for (const slide of finalSlides) {
      const logical = logicalById.get(slide.id)
      if (!logical) continue
      trackingSlides.push({
        slideId: slide.id,
        occurrenceId: logical.occurrenceId,
        lineIds: logical.lineIds,
        pageIndex: slide.pageIndex,
        pageCount: slide.pageCount
      })
    }
  }

  return trackingSlides
}

export function buildLyricTrackingDocument(
  input: BuildLyricTrackingDocumentInput
): LyricTrackingDocument {
  const lyrics = input.lyrics ?? ''
  const sourceRevision =
    input.sourceRevision ??
    computeLyricSourceRevision({
      lyrics,
      songUpdatedAt: input.songUpdatedAt,
      templateRevision: input.templateRevision,
      splitRules: null
    })

  if (!lyrics.trim()) {
    const empty = buildEmptyLyricStructure()
    return finalizeDocument(input.songId, sourceRevision, empty, [])
  }

  const sections = parseLyricsIntoSections(lyrics)
  const structure = buildLyricStructure({
    lyrics,
    idPrefix: input.songId,
    songId: input.songId,
    sourceRevision,
    sections,
    splitRules: null
  })

  const logicalMaps = input.logicalSlideMaps ?? structure.logicalSlideMaps
  const trackingSlides = mapFinalSlides(structure, logicalMaps, input.slides)

  return finalizeDocument(input.songId, sourceRevision, structure, trackingSlides)
}

function finalizeDocument(
  songId: string,
  sourceRevision: string,
  structure: LyricStructureBuildResult,
  slides: LyricTrackingSlide[]
): LyricTrackingDocument {
  const slidesById: Record<string, LyricTrackingSlide> = {}
  for (const slide of slides) {
    slidesById[slide.slideId] = slide
  }

  return {
    version: LYRIC_TRACKING_DOCUMENT_VERSION,
    songId,
    sourceRevision,
    sectionDefinitions: structure.sectionDefinitions,
    occurrences: structure.occurrences,
    slides,
    linesById: structure.linesById,
    slidesById,
    definitionsById: structure.definitionsById,
    occurrencesById: structure.occurrencesById
  }
}

/**
 * Build slides and tracking document from one shared parse (pre-fit path).
 */
export function buildLyricsSlidesAndTracking(args: {
  lyrics: string | null | undefined
  idPrefix: string
  songId: string
  splitRules?: import('../displayTemplates/types').DisplayTemplateSplitRules | null
  languageTag?: string | null
  songUpdatedAt?: string | number | Date | null
  templateRevision?: number
}): {
  slides: ProjectSlide[]
  document: LyricTrackingDocument
  logicalSlideMaps: LyricLogicalSlideMap[]
} {
  const lyrics = args.lyrics ?? ''
  const sourceRevision = computeLyricSourceRevision({
    lyrics,
    songUpdatedAt: args.songUpdatedAt,
    templateRevision: args.templateRevision,
    splitRules: args.splitRules
  })

  if (!lyrics.trim()) {
    const empty = buildEmptyLyricStructure()
    return {
      slides: [],
      logicalSlideMaps: [],
      document: finalizeDocument(args.songId, sourceRevision, empty, [])
    }
  }

  const sections = parseLyricsIntoSections(lyrics)
  const structure = buildLyricStructure({
    lyrics,
    idPrefix: args.idPrefix,
    songId: args.songId,
    sourceRevision,
    sections,
    splitRules: args.splitRules,
    languageTag: args.languageTag
  })

  const trackingSlides: LyricTrackingSlide[] = structure.logicalSlideMaps.map((m) => ({
    slideId: m.slideId,
    occurrenceId: m.occurrenceId,
    lineIds: m.lineIds
  }))

  return {
    slides: structure.slides,
    logicalSlideMaps: structure.logicalSlideMaps,
    document: finalizeDocument(args.songId, sourceRevision, structure, trackingSlides)
  }
}

export function attachTrackingToFinalSlides(
  document: LyricTrackingDocument,
  logicalSlideMaps: LyricLogicalSlideMap[],
  finalSlides: ProjectSlide[],
  structureLinesById: Record<string, import('./types').LyricLine>
): LyricTrackingDocument {
  const structure: LyricStructureBuildResult = {
    sectionDefinitions: document.sectionDefinitions,
    occurrences: document.occurrences,
    linesById: structureLinesById,
    definitionsById: document.definitionsById,
    occurrencesById: document.occurrencesById,
    logicalSlideMaps,
    slides: []
  }
  const trackingSlides = mapFinalSlides(structure, logicalSlideMaps, finalSlides)
  return finalizeDocument(document.songId, document.sourceRevision, structure, trackingSlides)
}
