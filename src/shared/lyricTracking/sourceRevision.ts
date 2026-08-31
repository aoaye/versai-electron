import { hashStringFnv1a } from '../textMeasurement/generatedPageHash'
import { effectiveSplitRules } from '../textMeasurement/applySplitRules'
import type { DisplayTemplateSplitRules } from '../displayTemplates/types'

export function computeLyricSourceRevision(args: {
  lyrics: string
  songUpdatedAt?: string | number | Date | null
  templateRevision?: number
  splitRules?: DisplayTemplateSplitRules | null
}): string {
  const rules = effectiveSplitRules(args.splitRules)
  const rulesKey = rules
    ? JSON.stringify({
        linesPerSlide: rules.linesPerSlide,
        maxLines: rules.maxLines,
        maxWords: rules.maxWords,
        maxCharacters: rules.maxCharacters
      })
    : ''
  const updated =
    args.songUpdatedAt instanceof Date
      ? args.songUpdatedAt.toISOString()
      : (args.songUpdatedAt ?? '')
  const payload = [args.lyrics.trim(), updated, String(args.templateRevision ?? 0), rulesKey].join(
    '\0'
  )
  return hashStringFnv1a(payload)
}
