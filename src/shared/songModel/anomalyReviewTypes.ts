import { hashStringFnv1a } from '../textMeasurement/generatedPageHash'
import type { AnomalyCode } from '../structuredGeneration/tasks/anomalyClassification'

export type AnomalyReviewDecisionKind = 'dismissed' | 'intentional'

export type VersionSuggestionKind = 'review_as_duplicate' | 'compare_as_alternate_version'

export interface SongAnomalyEvidence {
  songId: string
  songVersionId: string
  definitionId?: string
  occurrenceId?: string
  lineId?: string
  sourceSpanIds: string[]
}

export interface SongAnomalyFinding {
  findingKey: string
  code: AnomalyCode
  severity: 'info' | 'warning'
  title: string
  explanation: string
  evidence: SongAnomalyEvidence
  /** When true, SLM classification may refine explanation (never mutates structure). */
  ambiguous: boolean
}

export interface VersionSuggestionFinding {
  findingKey: string
  kind: VersionSuggestionKind
  severity: 'info' | 'warning'
  title: string
  explanation: string
  evidence: SongAnomalyEvidence
  comparedSongId: string
  comparedSongTitle?: string
  comparedVersionId?: string | null
  matchScore?: number
}

export interface AnomalyReviewScanResult {
  sourceHash: string
  anomalies: SongAnomalyFinding[]
  versionSuggestions: VersionSuggestionFinding[]
}

export interface AnomalyReviewDecisionRecord {
  songId: string
  songVersionId: string
  findingKey: string
  sourceHash: string
  decision: AnomalyReviewDecisionKind
  createdAt: Date
}

export function buildFindingKey(parts: {
  code: string
  sourceSpanIds: string[]
  comparedSongId?: string | null
  comparedVersionId?: string | null
}): string {
  const spanPart = [...parts.sourceSpanIds].sort().join('|')
  const comparePart = parts.comparedSongId
    ? `${parts.comparedSongId}:${parts.comparedVersionId ?? 'latest'}`
    : ''
  return hashStringFnv1a(`${parts.code}\0${spanPart}\0${comparePart}`)
}

export function isFindingSuppressed(
  findingKey: string,
  sourceHash: string,
  decisions: AnomalyReviewDecisionRecord[]
): boolean {
  return decisions.some(
    (entry) => entry.findingKey === findingKey && entry.sourceHash === sourceHash
  )
}

export function filterSuppressedFindings<T extends { findingKey: string }>(
  findings: T[],
  sourceHash: string,
  decisions: AnomalyReviewDecisionRecord[]
): T[] {
  return findings.filter(
    (finding) => !isFindingSuppressed(finding.findingKey, sourceHash, decisions)
  )
}
