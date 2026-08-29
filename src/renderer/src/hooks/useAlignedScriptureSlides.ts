import { useEffect, useMemo, useState } from 'react'
import type { ProjectSlide, ScriptureVerseInfo } from '../../../shared/types'
import type { BuildScriptureSlidesOptions } from '../utils/scriptureSlides'
import { buildScriptureSlides } from '../utils/scriptureSlides'
import { buildAlignedScriptureSlides } from '../utils/buildAlignedScriptureSlides'

type UseAlignedScriptureSlidesArgs = BuildScriptureSlidesOptions & {
  enabled: boolean
  secondaryTranslationId?: string | null
  verses: ScriptureVerseInfo[]
}

/** Stable empty list so consumers' effects do not re-fire on every render. */
const EMPTY_SLIDES: ProjectSlide[] = []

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
  secondaryTranslationLabel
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
        secondaryTranslationLabel: secondaryTranslationLabel ?? null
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
      secondaryTranslationLabel
    ]
  )

  const isAligning =
    enabled && verses.length > 0 && Boolean(secondaryTranslationId) && resolvedKey !== buildKey

  useEffect(() => {
    if (!enabled || verses.length === 0 || !secondaryTranslationId) {
      return
    }
    let cancelled = false
    void buildAlignedScriptureSlides(verses, {
      layout,
      translationLabel,
      rangeStart,
      rangeEnd,
      referenceLabel,
      arrangement,
      secondaryTranslationLabel,
      secondaryTranslationId
    }).then((built) => {
      if (!cancelled) {
        setSlides(built)
        setResolvedKey(buildKey)
      }
    })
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
    interimSlides
  ])

  if (!enabled || verses.length === 0) {
    return { slides: EMPTY_SLIDES, isAligning: false }
  }

  if (!secondaryTranslationId) {
    return { slides: interimSlides, isAligning: false }
  }

  return {
    slides: resolvedKey === buildKey ? slides : interimSlides,
    isAligning
  }
}
