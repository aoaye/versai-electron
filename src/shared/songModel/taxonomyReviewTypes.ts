import { hashStringFnv1a } from '../textMeasurement/generatedPageHash'

export type TaxonomyReviewDecisionKind = 'dismissed' | 'accepted'

export interface TaxonomySuggestionFinding {
  findingKey: string
  taxonomyId: string
  label: string
  confidence: number
  explanation: string
  evidenceSpanIds: string[]
  source: 'deterministic' | 'model'
  mediaSearchTerms?: string[]
}

export interface TaxonomyReviewScanResult {
  sourceHash: string
  suggestions: TaxonomySuggestionFinding[]
}

export interface TaxonomyReviewDecisionRecord {
  songId: string
  songVersionId: string
  findingKey: string
  sourceHash: string
  decision: TaxonomyReviewDecisionKind
  createdAt: Date
}

export function buildTaxonomyFindingKey(taxonomyId: string, evidenceSpanIds: string[]): string {
  const spanPart = [...evidenceSpanIds].sort().join('|')
  return hashStringFnv1a(`${taxonomyId}\0${spanPart}`)
}

export function isTaxonomyFindingSuppressed(
  findingKey: string,
  sourceHash: string,
  decisions: TaxonomyReviewDecisionRecord[]
): boolean {
  return decisions.some(
    (entry) => entry.findingKey === findingKey && entry.sourceHash === sourceHash
  )
}

export function filterSuppressedTaxonomyFindings(
  findings: TaxonomySuggestionFinding[],
  sourceHash: string,
  decisions: TaxonomyReviewDecisionRecord[]
): TaxonomySuggestionFinding[] {
  return findings.filter(
    (finding) => !isTaxonomyFindingSuppressed(finding.findingKey, sourceHash, decisions)
  )
}
