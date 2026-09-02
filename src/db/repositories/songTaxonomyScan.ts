import { buildSourceDocumentFromStructure } from '../../shared/songModel/buildSourceDocumentFromEditor'
import { detectDeterministicTaxonomySuggestions } from '../../shared/songModel/deterministicTaxonomySuggestions'
import type { TaxonomyReviewScanResult } from '../../shared/songModel/taxonomyReviewTypes'
import { filterSuppressedTaxonomyFindings } from '../../shared/songModel/taxonomyReviewTypes'
import type { PersistedSongStructure } from '../../shared/songModel/types'
import { listTaxonomyReviewDecisions } from './songTaxonomyReviewRepository'

export async function scanSongTaxonomySuggestions(input: {
  songId: string
  structure: PersistedSongStructure
  existingTags: string[]
}): Promise<TaxonomyReviewScanResult> {
  const source = buildSourceDocumentFromStructure(input.structure)
  const deterministic = detectDeterministicTaxonomySuggestions({
    source,
    existingTags: input.existingTags
  })
  const decisions = await listTaxonomyReviewDecisions(input.structure.version.id)
  return {
    sourceHash: deterministic.sourceHash,
    suggestions: filterSuppressedTaxonomyFindings(
      deterministic.suggestions,
      deterministic.sourceHash,
      decisions
    )
  }
}
