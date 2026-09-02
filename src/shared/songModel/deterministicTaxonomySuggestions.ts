import type { SourceDocument } from '../structuredGeneration/sourceSpans'
import {
  getTaxonomyEntry,
  normalizeTaxonomyAlias,
  REGISTERED_TAXONOMY,
  resolveTaxonomyIdFromTagName
} from '../taxonomy/registry'
import {
  buildTaxonomyFindingKey,
  type TaxonomyReviewScanResult,
  type TaxonomySuggestionFinding
} from './taxonomyReviewTypes'

function lyricHaystack(source: SourceDocument): string {
  return source.atoms
    .map((atom) => atom.text)
    .join(' ')
    .toLowerCase()
}

function spansMatchingAlias(source: SourceDocument, alias: string): string[] {
  const needle = normalizeTaxonomyAlias(alias)
  return source.atoms
    .filter((atom) => normalizeTaxonomyAlias(atom.text).includes(needle))
    .map((atom) => atom.id)
}

export function detectDeterministicTaxonomySuggestions(input: {
  source: SourceDocument
  existingTags: string[]
}): Omit<TaxonomyReviewScanResult, 'sourceHash'> & { sourceHash: string } {
  const appliedTaxonomyIds = new Set(
    input.existingTags
      .map((tag) => resolveTaxonomyIdFromTagName(tag))
      .filter((id): id is string => Boolean(id))
  )
  const haystack = lyricHaystack(input.source)
  const suggestions: TaxonomySuggestionFinding[] = []

  for (const entry of REGISTERED_TAXONOMY) {
    if (appliedTaxonomyIds.has(entry.id)) continue
    const matchedSpans = entry.aliases.flatMap((alias) => spansMatchingAlias(input.source, alias))
    const uniqueSpans = [...new Set(matchedSpans)]
    const aliasHit = entry.aliases.some((alias) => haystack.includes(normalizeTaxonomyAlias(alias)))
    if (!aliasHit && uniqueSpans.length === 0) continue

    suggestions.push({
      findingKey: buildTaxonomyFindingKey(
        entry.id,
        uniqueSpans.length ? uniqueSpans : ['document']
      ),
      taxonomyId: entry.id,
      label: entry.label,
      confidence: uniqueSpans.length > 0 ? 0.9 : 0.75,
      explanation: uniqueSpans.length
        ? `Lyric evidence matches taxonomy alias for "${entry.label}".`
        : `Lyric text suggests "${entry.label}" from registered aliases.`,
      evidenceSpanIds: uniqueSpans.length
        ? uniqueSpans
        : input.source.atoms.slice(0, 1).map((a) => a.id),
      source: 'deterministic',
      mediaSearchTerms: entry.mediaSearchTerms
    })
  }

  const deduped = new Map<string, TaxonomySuggestionFinding>()
  for (const suggestion of suggestions) {
    if (!deduped.has(suggestion.taxonomyId)) deduped.set(suggestion.taxonomyId, suggestion)
  }

  return {
    sourceHash: input.source.hash,
    suggestions: [...deduped.values()]
  }
}

export function mergeTaxonomyProposalSuggestions(
  base: TaxonomySuggestionFinding[],
  proposal: Array<{ taxonomyId: string; confidence: number; evidenceSpanIds: string[] }>
): TaxonomySuggestionFinding[] {
  const byId = new Map(base.map((entry) => [entry.taxonomyId, entry]))
  for (const entry of proposal) {
    const taxonomy = getTaxonomyEntry(entry.taxonomyId)
    if (!taxonomy) continue
    if (byId.has(entry.taxonomyId)) continue
    byId.set(entry.taxonomyId, {
      findingKey: buildTaxonomyFindingKey(entry.taxonomyId, entry.evidenceSpanIds),
      taxonomyId: entry.taxonomyId,
      label: taxonomy.label,
      confidence: entry.confidence,
      explanation: `Model suggestion for registered taxonomy "${taxonomy.label}".`,
      evidenceSpanIds: entry.evidenceSpanIds,
      source: 'model',
      mediaSearchTerms: taxonomy.mediaSearchTerms
    })
  }
  return [...byId.values()]
}
