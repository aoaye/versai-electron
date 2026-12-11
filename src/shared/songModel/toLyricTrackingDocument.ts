import { buildProjectionSlidesFromStructure } from './projectionSlides'
import type { ProjectSlide } from '../types'
import { splitSectionIntoSlideChunks } from '../lyricTracking/sectionSlideChunks'
import type {
  LyricLine,
  LyricLogicalSlideMap,
  LyricSectionDefinition,
  LyricSectionOccurrence,
  LyricTrackingDocument,
  LyricTrackingSlide
} from '../lyricTracking/types'
import { LYRIC_TRACKING_DOCUMENT_VERSION } from '../lyricTracking/types'
import type { PersistedSongStructure } from './types'

export interface ToLyricTrackingDocumentInput {
  structure: PersistedSongStructure
  songId: string
  idPrefix: string
  /** When provided, maps final deck slides onto occurrence lines (same as VRS-163 attach path). */
  slides?: ProjectSlide[]
  splitRules?: Parameters<typeof splitSectionIntoSlideChunks>[1]
  languageTag?: string | null
}

/**
 * Project persisted song structure into a VRS-163 LyricTrackingDocument.
 * Does not re-parse projected lyrics. sourceRevision = songVersionId.
 */
export function toLyricTrackingDocument(
  input: ToLyricTrackingDocumentInput
): LyricTrackingDocument {
  const { structure, songId, idPrefix } = input
  const sourceRevision = structure.version.id
  const arrangement =
    structure.arrangements.find((a) => a.isDefault) ?? structure.arrangements[0] ?? null

  const definitionsById: Record<string, LyricSectionDefinition> = {}
  const sectionDefinitions: LyricSectionDefinition[] = []
  const linesByDefinition = new Map<string, typeof structure.lines>()

  for (const line of structure.lines) {
    const list = linesByDefinition.get(line.definitionId) ?? []
    list.push(line)
    linesByDefinition.set(line.definitionId, list)
  }

  for (const def of structure.definitions) {
    const trackingDef: LyricSectionDefinition = {
      id: def.id,
      type: def.type,
      label: def.label,
      normalizedContentHash: def.contentHash,
      lineIds: []
    }
    definitionsById[def.id] = trackingDef
    sectionDefinitions.push(trackingDef)
  }

  const occurrences: LyricSectionOccurrence[] = []
  const occurrencesById: Record<string, LyricSectionOccurrence> = {}
  const linesById: Record<string, LyricLine> = {}
  const logicalSlideMaps: LyricLogicalSlideMap[] = []
  const typeOccurrenceCounts: Partial<Record<string, number>> = {}

  const orderedOcc =
    arrangement?.orderedOccurrenceIds
      .map((id) => structure.occurrences.find((o) => o.id === id))
      .filter((o): o is NonNullable<typeof o> => Boolean(o)) ??
    [...structure.occurrences].sort((a, b) => a.position - b.position)

  let slideIndex = 0
  const builtSlides: ProjectSlide[] = []

  for (const occ of orderedOcc) {
    const def = structure.definitions.find((d) => d.id === occ.definitionId)
    if (!def) continue

    typeOccurrenceCounts[def.type] = (typeOccurrenceCounts[def.type] ?? 0) + 1
    const occurrenceIndex = typeOccurrenceCounts[def.type]!

    const defLines = (linesByDefinition.get(def.id) ?? []).sort((a, b) => a.ordinal - b.ordinal)
    const occurrenceLineIds: string[] = []

    defLines.forEach((line, lineIndex) => {
      const lineId = `${occ.id}:L${lineIndex}`
      occurrenceLineIds.push(lineId)
      linesById[lineId] = {
        id: lineId,
        definitionId: def.id,
        occurrenceId: occ.id,
        occurrenceLineIndex: lineIndex,
        displayText: line.displayText,
        matchingText: line.matchingText
      }
      if (!definitionsById[def.id]!.lineIds.includes(lineId)) {
        definitionsById[def.id]!.lineIds.push(lineId)
      }
    })

    const trackingOcc: LyricSectionOccurrence = {
      id: occ.id,
      definitionId: def.id,
      parseIndex: occ.parseIndex,
      occurrenceIndex,
      type: def.type,
      label: occ.label
    }
    occurrences.push(trackingOcc)
    occurrencesById[occ.id] = trackingOcc

    const pseudoSection = {
      type: def.type,
      label: def.label,
      content: defLines.map((l) => l.displayText).join('\n'),
      index: occ.parseIndex
    }
    const chunks = splitSectionIntoSlideChunks(
      pseudoSection,
      input.splitRules ?? null,
      input.languageTag
    )
    for (const chunk of chunks) {
      slideIndex += 1
      const slideId = `${idPrefix}-${slideIndex}`
      const slide: ProjectSlide = { id: slideId, text: chunk.text }
      if (def.label) slide.roleContent = { body: chunk.text, section: def.label }
      builtSlides.push(slide)
      logicalSlideMaps.push({
        slideId,
        occurrenceId: occ.id,
        lineIds: occurrenceLineIds.slice(chunk.lineStart, chunk.lineEnd + 1)
      })
    }
  }

  for (let i = 0; i < occurrences.length; i += 1) {
    if (i > 0) occurrences[i]!.previousOccurrenceId = occurrences[i - 1]!.id
    if (i < occurrences.length - 1) occurrences[i]!.nextOccurrenceId = occurrences[i + 1]!.id
  }

  const authored = buildProjectionSlidesFromStructure(structure, idPrefix)
  if (authored && structure.projectionSlideGroups) {
    // The source document and the tracking document walk the same arrangement.
    const performed = orderedOcc.flatMap((occ) =>
      (linesByDefinition.get(occ.definitionId) ?? []).map((_, i) => `${occ.id}:L${i}`)
    )
    logicalSlideMaps.length = 0
    let offset = 0
    structure.projectionSlideGroups.forEach((group, i) => {
      const ids = performed.slice(offset, offset + group.sourceSpanIds.length)
      logicalSlideMaps.push({
        slideId: authored[i]!.id,
        occurrenceId: linesById[ids[0]!]!.occurrenceId,
        lineIds: ids
      })
      offset += ids.length
    })
  }
  const deck = input.slides && input.slides.length > 0 ? input.slides : builtSlides
  const slides: LyricTrackingSlide[] = []
  const slidesById: Record<string, LyricTrackingSlide> = {}

  if (input.slides && input.slides.length > 0) {
    // Map final slides by sourceSlideId / id onto logical maps when possible.
    const byLogicalId = new Map(logicalSlideMaps.map((m) => [m.slideId, m]))
    for (const slide of deck) {
      const key = slide.sourceSlideId ?? slide.id
      const logical =
        byLogicalId.get(key) ??
        logicalSlideMaps.find((m) => m.slideId.endsWith(key.split('-').pop() ?? '')) ??
        null
      if (!logical) continue
      const trackingSlide: LyricTrackingSlide = {
        slideId: slide.id,
        sourceSlideId: slide.sourceSlideId,
        occurrenceId: logical.occurrenceId,
        lineIds: logical.lineIds,
        pageIndex: slide.pageIndex,
        pageCount: slide.pageCount
      }
      slides.push(trackingSlide)
      slidesById[slide.id] = trackingSlide
    }
  } else {
    for (const map of logicalSlideMaps) {
      const trackingSlide: LyricTrackingSlide = {
        slideId: map.slideId,
        occurrenceId: map.occurrenceId,
        lineIds: map.lineIds
      }
      slides.push(trackingSlide)
      slidesById[map.slideId] = trackingSlide
    }
  }

  return {
    version: LYRIC_TRACKING_DOCUMENT_VERSION,
    songId,
    sourceRevision,
    sectionDefinitions,
    occurrences,
    slides,
    linesById,
    slidesById,
    definitionsById,
    occurrencesById
  }
}

/** Structural fields used for adapter parity checks (IDs excluded). */
export function structuralTrackingFingerprint(doc: LyricTrackingDocument): {
  occurrenceOrder: Array<{ type: string; label: string; parseIndex: number }>
  definitionFingerprints: Array<{
    type: string
    label: string
    contentHash: string
    lineTexts: string[]
  }>
  slideLineTexts: Array<{ slideId: string; texts: string[] }>
} {
  const definitionFingerprints = doc.sectionDefinitions.map((def) => ({
    type: def.type,
    label: def.label,
    contentHash: def.normalizedContentHash,
    lineTexts: def.lineIds.map((id) => doc.linesById[id]?.displayText ?? '')
  }))

  // For repeats, definition.lineIds in flat builder accumulate all occurrence lines;
  // normalize to unique display texts in occurrence order for comparison callers.
  return {
    occurrenceOrder: doc.occurrences.map((o) => ({
      type: o.type,
      label: o.label,
      parseIndex: o.parseIndex
    })),
    definitionFingerprints,
    slideLineTexts: doc.slides.map((s) => ({
      slideId: s.slideId.replace(/^.*(?=-\d+$)/, ''),
      texts: s.lineIds.map((id) => doc.linesById[id]?.displayText ?? '')
    }))
  }
}
