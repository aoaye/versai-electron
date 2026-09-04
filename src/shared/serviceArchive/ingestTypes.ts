/**
 * Archive ingest / chunk contracts (VRS-269).
 */

export const ARCHIVE_SOURCE_KEYS = [
  'transcript',
  'topics',
  'facts',
  'notes',
  'plans',
  'timelines'
] as const
export type ArchiveSourceKey = (typeof ARCHIVE_SOURCE_KEYS)[number]

export const ARCHIVE_CHUNK_PROFILE_VERSION = 'archive-chunks-v1' as const

export const ARCHIVE_INDEX_GENERATION_STATUSES = [
  'building',
  'ready',
  'active',
  'superseded',
  'failed'
] as const
export type ArchiveIndexGenerationStatus = (typeof ARCHIVE_INDEX_GENERATION_STATUSES)[number]

export const ARCHIVE_INGEST_JOB_STATUSES = [
  'pending',
  'running',
  'paused',
  'cancelled',
  'completed',
  'failed'
] as const
export type ArchiveIngestJobStatus = (typeof ARCHIVE_INGEST_JOB_STATUSES)[number]

export interface ArchiveSourceDocument {
  sourceKey: ArchiveSourceKey
  sourceRecordId: string
  text: string
  /** Hash of the authoritative source payload (skip when unchanged). */
  sourceHash: string
  metadata?: Record<string, unknown>
}

export interface ArchiveChunk {
  id: string
  sourceKey: ArchiveSourceKey
  sourceRecordId: string
  ordinal: number
  text: string
  searchText: string
  contentHash: string
  modelHash: string
  metadata: Record<string, unknown>
}

export interface ArchiveIngestCheckpoint {
  phase: 'chunk' | 'fts' | 'exact_matrix' | 'activate' | 'done'
  processedSourceRecordIds: string[]
  chunkCount: number
  lastError?: string | null
}

export interface ArchiveIngestJobRecord {
  id: string
  serviceRunId: string
  sourceKey: ArchiveSourceKey
  deletionGeneration: number
  status: ArchiveIngestJobStatus
  sourceHash: string
  checkpoint: ArchiveIngestCheckpoint
  errorMessage: string | null
  generationId: string | null
  createdAt: string
  updatedAt: string
  startedAt: string | null
  completedAt: string | null
}

export interface ArchiveIndexGenerationRecord {
  id: string
  profileVersion: string
  modelId: string
  chunkProfileVersion: string
  status: ArchiveIndexGenerationStatus
  isActive: boolean
  ready: boolean
  rowCount: number
  checksum: string
  exactMatrixBuilt: boolean
  exactMatrixRows: number
  dimension: number
  quantization: string
  errorMessage: string | null
  builtAt: string | null
  activatedAt: string | null
  createdAt: string
  updatedAt: string
}

export function isArchiveSourceKey(value: string): value is ArchiveSourceKey {
  return (ARCHIVE_SOURCE_KEYS as readonly string[]).includes(value)
}

export function emptyIngestCheckpoint(): ArchiveIngestCheckpoint {
  return {
    phase: 'chunk',
    processedSourceRecordIds: [],
    chunkCount: 0,
    lastError: null
  }
}
