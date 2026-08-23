import type { ProjectSlide, ScriptureVerseInfo } from '../../../shared/types'
import { buildScriptureSlides, type BuildScriptureSlidesOptions } from './scriptureSlides'

export type BuildAlignedScriptureSlidesOptions = BuildScriptureSlidesOptions & {
  secondaryTranslationId?: string | null
}

/**
 * Builds scripture slides with canonical secondary alignment when dual translations are active.
 */
export async function buildAlignedScriptureSlides(
  verses: ScriptureVerseInfo[],
  options: BuildAlignedScriptureSlidesOptions
): Promise<ProjectSlide[]> {
  const { secondaryTranslationId, ...slideOptions } = options
  if (!secondaryTranslationId || verses.length === 0) {
    return buildScriptureSlides(verses, slideOptions)
  }

  const label = slideOptions.secondaryTranslationLabel ?? secondaryTranslationId
  const response = await window.api.bible.alignSecondaryForPrimaryVerses(
    verses,
    secondaryTranslationId,
    label
  )
  if (!response.success || !response.data) {
    return buildScriptureSlides(verses, slideOptions)
  }

  return buildScriptureSlides(verses, {
    ...slideOptions,
    alignedSecondaries: response.data,
    secondaryTranslationLabel: label
  })
}
