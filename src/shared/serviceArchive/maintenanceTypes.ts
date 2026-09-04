/**
 * Archive maintenance contracts (VRS-273).
 *
 * Read-only integrity audit, resumable rebuild/reindex/migration orchestration,
 * and best-effort compaction with honest SQLite erasure limits. Reuses the
 * VRS-269 enqueue/build/activate/reconcile/cascade pipeline — never forks a
 * second activate path.
 */

import { z } from 'zod'
import {
  ARCHIVE_INDEX_GENERATION_STATUSES,
  ARCHIVE_SOURCE_KEYS,
  type ArchiveSourceKey
} from './ingestTypes'

/* ---------------------------------------------------------------------- */
/* Maintenance operations                                                 */
/* ---------------------------------------------------------------------- */

export const ARCHIVE_MAINTENANCE_OP_KINDS = [
  'audit',
  'reconcile',
  'scoped_rebuild',
  'full_rebuild',
  'compact'
] as const
export type ArchiveMaintenanceOpKind = (typeof ARCHIVE_MAINTENANCE_OP_KINDS)[number]

export const ARCHIVE_MAINTENANCE_STATUSES = [
  'pending',
  'running',
  'paused',
  'cancelled',
  'completed',
  'failed'
] as const
export type ArchiveMaintenanceStatus = (typeof ARCHIVE_MAINTENANCE_STATUSES)[number]

/* ---------------------------------------------------------------------- */
/* Integrity audit                                                        */
/* ---------------------------------------------------------------------- */

export const ARCHIVE_INTEGRITY_ISSUE_KINDS = [
  /** Archived service has no chunks under the active generation. */
  'missing',
  /** Chunk's recorded deletionGeneration is behind the archive's current one. */
  'stale',
  /** Chunk row cannot be parsed (missing text/hash/metadata). */
  'corrupt',
  /** Chunk claims a chunkProfileVersion / modelId this build does not know about. */
  'future_version',
  /** Chunk / FTS row belongs to a generation that no longer exists. */
  'orphan'
] as const
export type ArchiveIntegrityIssueKind = (typeof ARCHIVE_INTEGRITY_ISSUE_KINDS)[number]

export interface ArchiveIntegrityIssue {
  kind: ArchiveIntegrityIssueKind
  serviceRunId: string
  sourceKey: ArchiveSourceKey | null
  chunkId: string | null
  generationId: string | null
  detail: string
  /** Recorded deletionGeneration on the chunk (if applicable). */
  chunkDeletionGeneration?: number
  /** Archive's current deletionGeneration (if applicable). */
  archiveDeletionGeneration?: number
}

export interface ArchiveIntegrityReport {
  generatedAt: string
  activeGenerationId: string | null
  chunkProfileVersion: string
  profileVersion: string
  totals: {
    archivedServices: number
    chunks: number
    ftsRows: number
    orphanChunks: number
    orphanFtsRows: number
    missingServices: number
    staleChunks: number
    corruptChunks: number
    futureVersionChunks: number
  }
  issues: readonly ArchiveIntegrityIssue[]
  limitations: readonly ArchiveEraseLimitation[]
}

/* ---------------------------------------------------------------------- */
/* Honest erasure / compaction limitations                                */
/* ---------------------------------------------------------------------- */

export const ARCHIVE_ERASE_LIMITATION_CODES = [
  'sqlite_freelist',
  'sqlite_wal',
  'os_filesystem_residual',
  'backup_snapshot',
  'no_physical_wipe_guarantee'
] as const
export type ArchiveEraseLimitationCode = (typeof ARCHIVE_ERASE_LIMITATION_CODES)[number]

export interface ArchiveEraseLimitation {
  code: ArchiveEraseLimitationCode
  summary: string
}

export const ARCHIVE_ERASE_LIMITATION_MESSAGES: Record<ArchiveEraseLimitationCode, string> = {
  sqlite_freelist: 'SQLite reuses freelist pages; deleted rows may remain on disk until VACUUM.',
  sqlite_wal: 'Write-Ahead Log may retain deleted rows until the next checkpoint or WAL truncate.',
  os_filesystem_residual:
    'The operating system and underlying storage may retain sector-level copies after delete.',
  backup_snapshot:
    'Previous backup exports (.versai files) still contain the pre-delete rows on disk.',
  no_physical_wipe_guarantee:
    'VersAI cannot guarantee physical erasure; only logical absence from the app database.'
}

export function defaultArchiveEraseLimitations(): readonly ArchiveEraseLimitation[] {
  return ARCHIVE_ERASE_LIMITATION_CODES.map((code) => ({
    code,
    summary: ARCHIVE_ERASE_LIMITATION_MESSAGES[code]
  }))
}

/* ---------------------------------------------------------------------- */
/* Maintenance request + checkpoint                                       */
/* ---------------------------------------------------------------------- */

export interface ArchiveMaintenanceScope {
  /** For scoped_rebuild: restrict rebuild to these serviceRunIds. Empty = all. */
  serviceRunIds?: readonly string[]
  /** Restrict rebuild to these source keys. Empty = all sources for the run. */
  sourceKeys?: readonly ArchiveSourceKey[]
}

export interface ArchiveMaintenanceRequest {
  kind: ArchiveMaintenanceOpKind
  /** Caller-supplied request id so subsequent cancel/status can target this run. */
  requestId: string
  /** Human-readable label surfaced in the UI. */
  reason?: string | null
  /** Rebuild scope (ignored for audit/reconcile/compact). */
  scope?: ArchiveMaintenanceScope
  /**
   * For compact: minimum free bytes to demand before running VACUUM.
   * Defaults to the archive disk floor.
   */
  compactMinFreeBytes?: number
}

/**
 * Checkpoint pinning `deletionGeneration` per run + the model/profile versions
 * so a resumed run refuses to reintroduce text purged between crashes.
 */
export interface ArchiveMaintenanceCheckpoint {
  /** Frozen model id used for the rebuild. */
  pinnedModelId: string
  pinnedChunkProfileVersion: string
  pinnedProfileVersion: string
  /** Per-run deletionGeneration pinned at request time. */
  pinnedDeletionGenerations: Record<string, number>
  processedRuns: string[]
  processedSourceKeys: Record<string, ArchiveSourceKey[]>
  chunksWritten: number
  lastError?: string | null
}

export function emptyMaintenanceCheckpoint(
  pinnedModelId: string,
  pinnedChunkProfileVersion: string,
  pinnedProfileVersion: string
): ArchiveMaintenanceCheckpoint {
  return {
    pinnedModelId,
    pinnedChunkProfileVersion,
    pinnedProfileVersion,
    pinnedDeletionGenerations: {},
    processedRuns: [],
    processedSourceKeys: {},
    chunksWritten: 0,
    lastError: null
  }
}

export interface ArchiveMaintenanceProgress {
  processedRuns: number
  totalRuns: number
  processedSources: number
  totalSources: number
  chunksWritten: number
  phase: 'idle' | 'auditing' | 'reconciling' | 'rebuilding' | 'activating' | 'compacting' | 'done'
}

export function emptyMaintenanceProgress(): ArchiveMaintenanceProgress {
  return {
    processedRuns: 0,
    totalRuns: 0,
    processedSources: 0,
    totalSources: 0,
    chunksWritten: 0,
    phase: 'idle'
  }
}

export interface ArchiveMaintenanceStatusRecord {
  requestId: string
  kind: ArchiveMaintenanceOpKind
  status: ArchiveMaintenanceStatus
  reason: string | null
  scope: ArchiveMaintenanceScope | null
  checkpoint: ArchiveMaintenanceCheckpoint | null
  progress: ArchiveMaintenanceProgress
  createdAt: string
  updatedAt: string
  startedAt: string | null
  completedAt: string | null
  errorMessage: string | null
  /** Attached when the op is `audit`. */
  auditReport?: ArchiveIntegrityReport | null
  /** Attached when the op is `compact`. */
  compactResult?: ArchiveCompactResult | null
  limitations: readonly ArchiveEraseLimitation[]
}

export interface ArchiveCompactResult {
  /** Total bytes reclaimed as reported by VACUUM (may be 0 or negative on some platforms). */
  bytesReclaimed: number
  /** WAL checkpoint result — `null` when WAL is not in use. */
  walCheckpointed: number | null
  /** True when VACUUM completed without throwing. */
  vacuumRan: boolean
  /** Documented residuals we cannot wipe. */
  limitations: readonly ArchiveEraseLimitation[]
  /** Bytes free on the archive disk before / after (best-effort). */
  freeBytesBefore: number
  freeBytesAfter: number
  /** Reason we refused compaction, if any (e.g., low disk, backup running). */
  refusedReason?: string | null
}

/* ---------------------------------------------------------------------- */
/* Zod schemas                                                            */
/* ---------------------------------------------------------------------- */

export const archiveMaintenanceOpKindSchema = z.enum(ARCHIVE_MAINTENANCE_OP_KINDS)
export const archiveMaintenanceStatusSchema = z.enum(ARCHIVE_MAINTENANCE_STATUSES)
export const archiveIntegrityIssueKindSchema = z.enum(ARCHIVE_INTEGRITY_ISSUE_KINDS)
export const archiveEraseLimitationCodeSchema = z.enum(ARCHIVE_ERASE_LIMITATION_CODES)

export const archiveEraseLimitationSchema = z
  .object({
    code: archiveEraseLimitationCodeSchema,
    summary: z.string().min(1)
  })
  .strict()

export const archiveIntegrityIssueSchema = z
  .object({
    kind: archiveIntegrityIssueKindSchema,
    serviceRunId: z.string().min(1),
    sourceKey: z.enum(ARCHIVE_SOURCE_KEYS).nullable(),
    chunkId: z.string().min(1).nullable(),
    generationId: z.string().min(1).nullable(),
    detail: z.string(),
    chunkDeletionGeneration: z.number().int().nonnegative().optional(),
    archiveDeletionGeneration: z.number().int().nonnegative().optional()
  })
  .strict()

export const archiveIntegrityReportSchema = z
  .object({
    generatedAt: z.string().min(1),
    activeGenerationId: z.string().min(1).nullable(),
    chunkProfileVersion: z.string(),
    profileVersion: z.string(),
    totals: z
      .object({
        archivedServices: z.number().int().nonnegative(),
        chunks: z.number().int().nonnegative(),
        ftsRows: z.number().int().nonnegative(),
        orphanChunks: z.number().int().nonnegative(),
        orphanFtsRows: z.number().int().nonnegative(),
        missingServices: z.number().int().nonnegative(),
        staleChunks: z.number().int().nonnegative(),
        corruptChunks: z.number().int().nonnegative(),
        futureVersionChunks: z.number().int().nonnegative()
      })
      .strict(),
    issues: z.array(archiveIntegrityIssueSchema).readonly(),
    limitations: z.array(archiveEraseLimitationSchema).readonly()
  })
  .strict()

export const archiveMaintenanceScopeSchema = z
  .object({
    serviceRunIds: z.array(z.string().min(1)).max(1024).optional(),
    sourceKeys: z.array(z.enum(ARCHIVE_SOURCE_KEYS)).max(ARCHIVE_SOURCE_KEYS.length).optional()
  })
  .strict()

export const archiveMaintenanceRequestSchema = z
  .object({
    kind: archiveMaintenanceOpKindSchema,
    requestId: z.string().min(1).max(128),
    reason: z.string().max(1024).nullable().optional(),
    scope: archiveMaintenanceScopeSchema.optional(),
    compactMinFreeBytes: z.number().int().nonnegative().optional()
  })
  .strict()

export const archiveMaintenanceCheckpointSchema = z
  .object({
    pinnedModelId: z.string(),
    pinnedChunkProfileVersion: z.string(),
    pinnedProfileVersion: z.string(),
    pinnedDeletionGenerations: z.record(z.string(), z.number().int().nonnegative()),
    processedRuns: z.array(z.string().min(1)),
    processedSourceKeys: z.record(z.string(), z.array(z.enum(ARCHIVE_SOURCE_KEYS))),
    chunksWritten: z.number().int().nonnegative(),
    lastError: z.string().nullable().optional()
  })
  .strict()

export const archiveMaintenanceProgressSchema = z
  .object({
    processedRuns: z.number().int().nonnegative(),
    totalRuns: z.number().int().nonnegative(),
    processedSources: z.number().int().nonnegative(),
    totalSources: z.number().int().nonnegative(),
    chunksWritten: z.number().int().nonnegative(),
    phase: z.enum([
      'idle',
      'auditing',
      'reconciling',
      'rebuilding',
      'activating',
      'compacting',
      'done'
    ])
  })
  .strict()

export const archiveCompactResultSchema = z
  .object({
    bytesReclaimed: z.number(),
    walCheckpointed: z.number().nullable(),
    vacuumRan: z.boolean(),
    limitations: z.array(archiveEraseLimitationSchema).readonly(),
    freeBytesBefore: z.number().int().nonnegative(),
    freeBytesAfter: z.number().int().nonnegative(),
    refusedReason: z.string().nullable().optional()
  })
  .strict()

export const archiveMaintenanceStatusRecordSchema = z
  .object({
    requestId: z.string().min(1),
    kind: archiveMaintenanceOpKindSchema,
    status: archiveMaintenanceStatusSchema,
    reason: z.string().nullable(),
    scope: archiveMaintenanceScopeSchema.nullable(),
    checkpoint: archiveMaintenanceCheckpointSchema.nullable(),
    progress: archiveMaintenanceProgressSchema,
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
    startedAt: z.string().min(1).nullable(),
    completedAt: z.string().min(1).nullable(),
    errorMessage: z.string().nullable(),
    auditReport: archiveIntegrityReportSchema.nullable().optional(),
    compactResult: archiveCompactResultSchema.nullable().optional(),
    limitations: z.array(archiveEraseLimitationSchema).readonly()
  })
  .strict()

/** Reference the generation status enum so downstream migration UIs stay in sync. */
export const archiveGenerationStatusSchema = z.enum(ARCHIVE_INDEX_GENERATION_STATUSES)
