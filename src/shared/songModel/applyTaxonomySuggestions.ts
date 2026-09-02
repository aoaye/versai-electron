import { tagNameForTaxonomyId } from '../taxonomy/registry'
import type { TaxonomySuggestionFinding } from './taxonomyReviewTypes'

export function applyTaxonomySuggestionsToTags(
  existingTags: string[],
  accepted: TaxonomySuggestionFinding[]
): { ok: true; tags: string[] } | { ok: false; errors: string[] } {
  const next = [...existingTags]
  const errors: string[] = []
  for (const suggestion of accepted) {
    const tagName = tagNameForTaxonomyId(suggestion.taxonomyId)
    if (!tagName) {
      errors.push(`Unknown taxonomy ID: ${suggestion.taxonomyId}`)
      continue
    }
    if (!next.some((tag) => tag.toLowerCase() === tagName.toLowerCase())) {
      next.push(tagName)
    }
  }
  if (errors.length) return { ok: false, errors }
  return { ok: true, tags: next }
}

export function buildLocalMediaSearchQuery(suggestion: TaxonomySuggestionFinding): string {
  if (suggestion.mediaSearchTerms?.length) return suggestion.mediaSearchTerms[0]!
  return suggestion.label
}
