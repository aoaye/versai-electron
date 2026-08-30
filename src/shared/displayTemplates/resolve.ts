import { isScriptureSlide } from '../scriptureSlide'
import type { ProjectSlide } from '../types'
import {
  BUILTIN_DISPLAY_TEMPLATES,
  BUILTIN_TEMPLATE_IDS,
  getBuiltinDisplayTemplate
} from './builtins'
import { cloneJson } from './clone'
import { defaultDisplayTemplateAssignments } from './normalize'
import type {
  DisplayContentType,
  DisplayOutputId,
  DisplayTemplate,
  DisplayTemplateAssignments
} from './types'

export function contentTypeForSlide(slide?: ProjectSlide | null): DisplayContentType {
  if (isScriptureSlide(slide)) return 'scripture'
  if (slide?.generatedContentType) return slide.generatedContentType
  // Fallback when no live/active ProjectItem.type is threaded (VRS-123). Prefer
  // explicit `contentType` / `liveContentType` for song/media/other/presentation.
  return 'presentation'
}

/**
 * Resolve the assignment-matrix row for live/preview: agenda item type wins,
 * then slide-stamped generatedContentType, then slide heuristics.
 */
export function resolveContentTypeForCue(args: {
  itemType?: DisplayContentType | null
  slide?: ProjectSlide | null
}): DisplayContentType {
  if (isScriptureSlide(args.slide)) return 'scripture'
  if (args.itemType) return args.itemType
  return contentTypeForSlide(args.slide)
}

export function resolveTemplateId(
  assignments: DisplayTemplateAssignments | undefined,
  contentType: DisplayContentType,
  outputId: DisplayOutputId
): string {
  const fallback = defaultDisplayTemplateAssignments()
  const fromOutput = assignments?.byOutput?.[outputId]?.[contentType]
  if (typeof fromOutput === 'string' && fromOutput) return fromOutput
  const fromDefault = assignments?.defaults?.[contentType]
  if (typeof fromDefault === 'string' && fromDefault) return fromDefault
  return (
    fallback.byOutput?.[outputId]?.[contentType] ??
    fallback.defaults[contentType] ??
    BUILTIN_TEMPLATE_IDS.presentationFullscreen
  )
}

export function findDisplayTemplate(
  templates: DisplayTemplate[] | undefined,
  id: string
): DisplayTemplate {
  const fromList = templates?.find((t) => t.id === id)
  if (fromList) return cloneJson(fromList)
  const builtin = getBuiltinDisplayTemplate(id)
  if (builtin) return cloneJson(builtin)
  return cloneJson(
    getBuiltinDisplayTemplate(BUILTIN_TEMPLATE_IDS.presentationFullscreen) ??
      BUILTIN_DISPLAY_TEMPLATES[2]!
  )
}

export function resolveDisplayTemplate(args: {
  templates?: DisplayTemplate[]
  assignments?: DisplayTemplateAssignments
  outputId: DisplayOutputId
  slide?: ProjectSlide | null
  contentType?: DisplayContentType
}): DisplayTemplate {
  // Scripture slides always resolve as scripture even if item type is wrong.
  // For non-scripture, prefer explicit contentType (live/active item type) over
  // slide heuristics that otherwise default everything to presentation.
  const contentType = isScriptureSlide(args.slide)
    ? 'scripture'
    : (args.contentType ?? contentTypeForSlide(args.slide))
  // Authored lower-third slides keep lower-third compositor behaviour on every output
  // (pre-VRS-118 ProjectSlide.layout), independent of the assignment matrix.
  if (args.slide?.layout === 'lower-third' && contentType !== 'scripture') {
    return findDisplayTemplate(args.templates, BUILTIN_TEMPLATE_IDS.lowerThird)
  }
  const id = resolveTemplateId(args.assignments, contentType, args.outputId)
  return findDisplayTemplate(args.templates, id)
}
