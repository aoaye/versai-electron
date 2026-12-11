import { createBlankDisplayTemplate } from '../displayTemplates/library'
import { resolveAvailableBox } from '../displayTemplates/availableBox'
import type { DisplayTemplateRegion } from '../displayTemplates/types'
import type { SlideGroupingProposal } from '../structuredGeneration/tasks/slideGrouping'
import { validateSlideGroupingProposal } from '../structuredGeneration/tasks/slideGrouping'
import type { SourceDocument } from '../structuredGeneration/sourceSpans'
import { fitGeneratedSlideGroup } from '../textMeasurement/fitGeneratedSlideContent'
import type { TextMeasurer } from '../textMeasurement/types'
import { buildProjectSlidesFromGroups, buildDefaultProjectionSlideGroups } from './projectionSlides'
import type { ProjectionSlideGroupRecord } from './types'

export interface SlideGroupingMeasurementContext {
  templateRevision: number
  variantKey: string
  authoritativeOutputId: string
}

export interface EvaluateSlideGroupingProposalInput {
  box?: { width: number; height: number }
  source: SourceDocument
  proposal: SlideGroupingProposal
  measurer: TextMeasurer
  region?: DisplayTemplateRegion
  measurementContext?: SlideGroupingMeasurementContext
  baselineGroups?: ProjectionSlideGroupRecord[] | null
  /** When set, used as baseline instead of one-line-per-slide default. */
  currentProjectionSlideGroups?: ProjectionSlideGroupRecord[] | null
}

export interface EvaluateSlideGroupingProposalResult {
  ok: boolean
  validationErrors: string[]
  proposedFits: boolean
  baselineFits: boolean
  rejectReasons: string[]
  proposedSlideCount: number
  baselineSlideCount: number
  proposedOverflowCount: number
}

function defaultTemplateAndRegion(): {
  template: ReturnType<typeof createBlankDisplayTemplate>
  region: DisplayTemplateRegion
} {
  const template = createBlankDisplayTemplate('coach')
  const region = template.regions.find((entry) => entry.visible) ?? template.regions[0]!
  return { template, region }
}

export async function evaluateSlideGroupingProposal(
  input: EvaluateSlideGroupingProposalInput
): Promise<EvaluateSlideGroupingProposalResult> {
  const validation = validateSlideGroupingProposal({ document: input.source }, input.proposal)
  if (!validation.ok || !validation.value) {
    return {
      ok: false,
      validationErrors: validation.errors,
      proposedFits: false,
      baselineFits: false,
      rejectReasons: validation.errors,
      proposedSlideCount: 0,
      baselineSlideCount: 0,
      proposedOverflowCount: 0
    }
  }

  const { template, region: defaultRegion } = defaultTemplateAndRegion()
  const region = input.region ?? defaultRegion
  const box = input.box ??
    resolveAvailableBox({
      template,
      regionId: region.id,
      outputWidth: template.referenceWidth,
      outputHeight: template.referenceHeight,
      fitMode: 'none'
    }) ?? {
      width: template.referenceWidth,
      height: template.referenceHeight,
      frameWidth: template.referenceWidth,
      frameHeight: template.referenceHeight,
      x: 0,
      y: 0
    }
  const sourceGroupId = `coach:${input.source.hash}`

  async function measureGroups(groups: ProjectionSlideGroupRecord[]): Promise<{
    fits: boolean
    overflowCount: number
    slideCount: number
  }> {
    const slides = buildProjectSlidesFromGroups(input.source, groups, 'coach')
    if (slides.length === 0) {
      return { fits: false, overflowCount: 1, slideCount: 0 }
    }
    const fitted = await fitGeneratedSlideGroup(slides, {
      region,
      box,
      measurer: input.measurer,
      sourceGroupId
    })
    const overflowCount = fitted.filter((slide) => slide.fitOverflows).length
    return {
      fits: overflowCount === 0,
      overflowCount,
      slideCount: fitted.length
    }
  }

  const proposedGroups = validation.value.groups.map((group) => ({
    sourceSpanIds: group.sourceSpanIds
  }))
  const proposed = await measureGroups(proposedGroups)

  const baselineGroups =
    input.baselineGroups ??
    (input.currentProjectionSlideGroups?.length
      ? input.currentProjectionSlideGroups
      : buildDefaultProjectionSlideGroups(input.source))
  const baseline = await measureGroups(baselineGroups)

  const rejectReasons: string[] = []
  if (!proposed.fits) {
    rejectReasons.push(
      proposed.overflowCount > 0
        ? `${proposed.overflowCount} proposed slide group(s) overflow measured fit`
        : 'No valid slide groups in proposal'
    )
  }

  return {
    ok: proposed.fits,
    validationErrors: [],
    proposedFits: proposed.fits,
    baselineFits: baseline.fits,
    rejectReasons,
    proposedSlideCount: proposed.slideCount,
    baselineSlideCount: baseline.slideCount,
    proposedOverflowCount: proposed.overflowCount
  }
}
