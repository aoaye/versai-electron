import { useEffect, useMemo, useState } from 'react'
import type { ProjectSlide, ScriptureVerseInfo } from '../../../shared/types'
import type { BuildScriptureSlidesOptions } from '../utils/scriptureSlides'
import { buildScriptureSlides } from '../utils/scriptureSlides'
import { buildAlignedScriptureSlides } from '../utils/buildAlignedScriptureSlides'
import {
  buildScriptureSlidesWithDisplayFit,
  fitScriptureSlidesWithDisplayFit,
  type ScriptureDisplayFitContext
} from '../utils/scriptureSlidesWithDisplayFit'

type UseAlignedScriptureSlidesArgs = BuildScriptureSlidesOptions & {
  enabled: boolean
  secondaryTranslationId?: string | null
  verses: ScriptureVerseInfo[]
  /** When provided, preview/go-live slides are fit + paginated (VRS-121). */
  displayFit?: ScriptureDisplayFitContext
}

/** Stable empty list so consumers' effects do not re-fire on every render. */
const EMPTY_SLIDES: ProjectSlide[] = []

export async function buildAlignedAndFittedScriptureSlides(args: {
  verses: ScriptureVerseInfo[]
  secondaryTranslationId?: string | null
  layout: BuildScriptureSlidesOptions['layout']
  translationLabel: string
  rangeStart: number
  rangeEnd: number
  referenceLabel?: string
  arrangement?: BuildScriptureSlidesOptions['arrangement']
  secondaryTranslationLabel?: string
  displayFit?: ScriptureDisplayFitContext
}): Promise<ProjectSlide[]> {
  const {
    verses,
    secondaryTranslationId,
    layout,
    translationLabel,
    rangeStart,
    rangeEnd,
    referenceLabel,
    arrangement,
    secondaryTranslationLabel,
    displayFit
  } = args
  if (secondaryTranslationId) {
    const built = await buildAlignedScriptureSlides(verses, {
      layout,
      translationLabel,
      rangeStart,
      rangeEnd,
      referenceLabel,
      arrangement,
      secondaryTranslationLabel,
      secondaryTranslationId
    })
    return displayFit ? fitScriptureSlidesWithDisplayFit(built, { arrangement }, displayFit) : built
  }
  return buildScriptureSlidesWithDisplayFit(
    verses,
    {
      layout,
      translationLabel,
      rangeStart,
      rangeEnd,
      referenceLabel,
      arrangement
    },
    displayFit ?? {}
  )
}

export function useAlignedScriptureSlides({
  enabled,
  verses,
  secondaryTranslationId,
  layout,
  translationLabel,
  rangeStart,
  rangeEnd,
  referenceLabel,
  arrangement,
  secondaryTranslationLabel,
  displayFit
}: UseAlignedScriptureSlidesArgs): { slides: ProjectSlide[]; isAligning: boolean } {
  const [slides, setSlides] = useState<ProjectSlide[]>(EMPTY_SLIDES)
  const [resolvedKey, setResolvedKey] = useState<string | null>(null)

  const primaryOnlyOptions = useMemo(
    () => ({
      layout,
      translationLabel,
      rangeStart,
      rangeEnd,
      referenceLabel,
      arrangement
    }),
    [layout, translationLabel, rangeStart, rangeEnd, referenceLabel, arrangement]
  )

  const displayFitKey = useMemo(
    () =>
      JSON.stringify({
        templates: displayFit?.templates?.map((t) => `${t.id}:${t.revision}`) ?? null,
        assignments: displayFit?.assignments ?? null,
        font: displayFit?.defaultPresentationFont ?? null
      }),
    [displayFit]
  )

  const interimSlides = useMemo(
    () =>
      enabled && verses.length > 0
        ? buildScriptureSlides(verses, primaryOnlyOptions)
        : EMPTY_SLIDES,
    [enabled, verses, primaryOnlyOptions]
  )

  const buildKey = useMemo(
    () =>
      JSON.stringify({
        enabled,
        secondaryTranslationId: secondaryTranslationId ?? null,
        verseIds: verses.map((verse) => verse.id),
        layout,
        translationLabel,
        rangeStart,
        rangeEnd,
        referenceLabel: referenceLabel ?? null,
        arrangement: arrangement ?? null,
        secondaryTranslationLabel: secondaryTranslationLabel ?? null,
        displayFitKey
      }),
    [
      enabled,
      verses,
      secondaryTranslationId,
      layout,
      translationLabel,
      rangeStart,
      rangeEnd,
      referenceLabel,
      arrangement,
      secondaryTranslationLabel,
      displayFitKey
    ]
  )

  const needsAsync =
    enabled && verses.length > 0 && (Boolean(secondaryTranslationId) || Boolean(displayFit))

  const isAligning = needsAsync && resolvedKey !== buildKey

  useEffect(() => {
    if (!enabled || verses.length === 0) {
      return
    }
    if (!secondaryTranslationId && !displayFit) {
      return
    }

    let cancelled = false
    const generation = buildKey

    void (async () => {
      const built = await buildAlignedAndFittedScriptureSlides({
        verses,
        secondaryTranslationId,
        layout,
        translationLabel,
        rangeStart,
        rangeEnd,
        referenceLabel,
        arrangement,
        secondaryTranslationLabel,
        displayFit
      })
      if (!cancelled && generation === buildKey) {
        setSlides(built)
        setResolvedKey(buildKey)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [
    buildKey,
    enabled,
    verses,
    secondaryTranslationId,
    layout,
    translationLabel,
    rangeStart,
    rangeEnd,
    referenceLabel,
    arrangement,
    secondaryTranslationLabel,
    displayFit,
    interimSlides
  ])

  if (!enabled || verses.length === 0) {
    return { slides: EMPTY_SLIDES, isAligning: false }
  }

  if (!needsAsync) {
    return { slides: interimSlides, isAligning: false }
  }

  // With displayFit, never expose sync interim slides (no page metadata) to
  // Add Flow / preview / go-live — wait for the fitted generation to resolve.
  if (displayFit && resolvedKey !== buildKey) {
    return { slides: EMPTY_SLIDES, isAligning: true }
  }

  return {
    slides: resolvedKey === buildKey ? slides : interimSlides,
    isAligning
  }
}
