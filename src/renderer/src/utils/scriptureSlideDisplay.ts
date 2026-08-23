import type {
  ScriptureArrangement,
  ScriptureSlideBlock,
  ScriptureSlideContent,
  TranslationDisplayMode
} from '../../../shared/types'

export function resolveScriptureBlocks(
  content: ScriptureSlideContent,
  translationDisplay: TranslationDisplayMode
): {
  arrangement: ScriptureArrangement
  primary: ScriptureSlideBlock
  secondary?: ScriptureSlideBlock
  combinedReference?: string
} {
  const { primary, secondary, arrangement } = content
  if (!secondary || translationDisplay === 'primary') {
    return { arrangement, primary }
  }
  if (translationDisplay === 'secondary') {
    return { arrangement, primary: secondary }
  }
  if (arrangement === 'reference-view') {
    return {
      arrangement,
      primary,
      combinedReference: `${primary.reference} (${primary.label} / ${secondary.label})`
    }
  }
  return { arrangement, primary, secondary }
}
