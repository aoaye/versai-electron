/**
 * Shared adapter contract for archive retrieval profiles (VRS-268).
 */

import type {
  ArchiveCorpusSizeClass,
  ArchiveRetrievalGateDecision,
  ArchiveRetrievalProfileId
} from '../../../../src/shared/serviceArchive/archiveRetrievalProfile'
import type { ArchiveSyntheticCorpus } from '../corpus'

export interface ArchiveSearchHit {
  documentId: string
  score: number
}

export interface ArchiveAdapterLifecycleMetrics {
  indexBuildMs: number
  updateMs: number
  deleteMs: number
  rebuildMs: number
  rssBytes: number
  diskBytes: number
  rowCount: number
}

export interface ArchiveAdapterSearchMetrics {
  recallAt1: number
  mrr: number
  queryLatencyMsP95: number
}

export interface ArchiveAdapterRunResult {
  profileId: ArchiveRetrievalProfileId
  status: ArchiveRetrievalGateDecision | 'ok'
  corpusSize: ArchiveCorpusSizeClass
  unavailableReason?: string
  lifecycle?: ArchiveAdapterLifecycleMetrics
  search?: ArchiveAdapterSearchMetrics
  acceleratorMetadata?: {
    generation: number
    checksum: string
    modelId: string
    dimension: number
    quantization: string
    builtAt: string
  }
}

export interface ArchiveRetrievalAdapter {
  readonly profileId: ArchiveRetrievalProfileId
  run(corpus: ArchiveSyntheticCorpus): Promise<ArchiveAdapterRunResult>
}

export function percentile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return 0
  const idx = Math.min(
    sortedAsc.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedAsc.length) - 1)
  )
  return sortedAsc[idx] ?? 0
}

export function scoreRecallAt1(
  relevantIds: readonly string[],
  hits: readonly ArchiveSearchHit[]
): number {
  if (relevantIds.length === 0 || hits.length === 0) return 0
  const top = hits[0]
  return top && relevantIds.includes(top.documentId) ? 1 : 0
}

export function scoreMrr(
  relevantIds: readonly string[],
  hits: readonly ArchiveSearchHit[]
): number {
  const set = new Set(relevantIds)
  const index = hits.findIndex((hit) => set.has(hit.documentId))
  if (index < 0) return 0
  return 1 / (index + 1)
}

export function estimateRssBytes(rowCount: number, bytesPerRow: number): number {
  // Deterministic estimate for CI (not a live process sample).
  return rowCount * bytesPerRow + 2_000_000
}
