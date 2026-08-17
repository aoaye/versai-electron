import type { ProjectSlide } from '../../../shared/types'

/**
 * Resolve slides shown in the preview pane: transient library deck wins over agenda content.
 */
export function selectPreviewSlides(
  transientPreviewSlides: ProjectSlide[],
  activeServiceId: string | null,
  slidesByItemId: Record<string, ProjectSlide[]>
): ProjectSlide[] {
  if (transientPreviewSlides.length > 0) {
    return transientPreviewSlides
  }
  if (activeServiceId) {
    return slidesByItemId[activeServiceId] ?? []
  }
  return []
}
