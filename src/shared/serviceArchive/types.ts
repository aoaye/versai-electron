/**
 * Local service archive contracts (VRS-267).
 *
 * The relational Epic 38 service run remains authoritative. Archive records
 * identify retained evidence by id — they never copy model prose into factual fields.
 * Search indexes, graphs, caches, media derivatives, and generated answers are
 * derived and rebuildable; deletion propagates via deletionGeneration + cascade targets.
 */

import type { ServiceEventDataLevel, ServiceRunStatus } from '../serviceEvents'
import type { TranscriptRetentionMode } from '../serviceTranscript'

/** Pinned contract version for ArchivedService serialization / migration. */
export const ARCHIVE_CONTRACT_VERSION = 1 as const

export const ARCHIVE_LIFECYCLE_STATES = [
  'DRAFT',
  'FINALIZED',
  'REOPENED',
  'TOMBSTONED',
  'DELETED'
] as const
export type ArchiveLifecycleState = (typeof ARCHIVE_LIFECYCLE_STATES)[number]

/**
 * Typed pointers at Epic 38 (and future) record ids.
 * Factual fields must never carry model prose — only ids + metadata.
 */
export const ARCHIVE_EVIDENCE_KINDS = [
  'transcript_segment',
  'service_event',
  'analysis_run',
  'timeline_version',
  'topic_detection_version',
  'fact_version',
  'note_version',
  'plan_snapshot',
  'plan_actual_alignment_version'
] as const
export type ArchiveEvidenceKind = (typeof ARCHIVE_EVIDENCE_KINDS)[number]

/**
 * Cascade targets for archive deletion / tombstone.
 * Understanding rows seed from `serviceUnderstandingPurge.ts`; remaining
 * entries are typed stubs for later tickets (indexes, graphs, caches, media, answers).
 */
export const ARCHIVE_CASCADE_TARGETS = [
  'service_note_versions',
  'service_fact_versions',
  'topic_detection_versions',
  'plan_actual_alignment_versions',
  'service_plan_snapshots',
  'service_timeline_versions',
  'transcript_segments',
  'analysis_runs',
  'search_indexes',
  'knowledge_graph_projections',
  'derived_caches',
  'media_derivatives',
  'generated_answers'
] as const
export type ArchiveCascadeTarget = (typeof ARCHIVE_CASCADE_TARGETS)[number]

/** Understanding-derived cascade targets matching VRS-226 purge roots. */
export const ARCHIVE_UNDERSTANDING_CASCADE_TARGETS = [
  'service_note_versions',
  'service_fact_versions',
  'topic_detection_versions',
  'plan_actual_alignment_versions',
  'service_plan_snapshots',
  'service_timeline_versions'
] as const satisfies readonly ArchiveCascadeTarget[]

export const ARCHIVE_PRIVACY_CLASSES = ['LOCAL_DEVICE', 'OPERATOR_ONLY', 'ORG_LOCAL'] as const
export type ArchivePrivacyClass = (typeof ARCHIVE_PRIVACY_CLASSES)[number]

/**
 * Reuses Epic 38 data-level vocabulary so factual / interpreted / synthesized
 * remain independently queryable and regenerable.
 */
export type ArchiveDataLevel = ServiceEventDataLevel

export interface ArchiveEvidenceRef {
  kind: ArchiveEvidenceKind
  /** Epic 38 row id (segment, event, version root, analysis run, …). */
  id: string
  /** When known — never invent; omit rather than guess. */
  dataLevel?: ArchiveDataLevel
  /** Version number on versioned understanding roots when applicable. */
  version?: number
  /** Analysis provenance id when the evidence was produced by an analysis run. */
  analysisRunId?: string | null
}

/**
 * Retention policy derived from transcript retention — do not fork modes.
 * Tombstone / delete rules are archive-specific overlays.
 */
export interface ArchiveRetentionPolicy {
  /** Same closed set as `TranscriptRetentionMode` (OFF / SESSION_ONLY / SAVE_LOCAL). */
  transcriptRetentionMode: TranscriptRetentionMode
  /**
   * Whether a durable local archive row may exist for this run.
   * OFF → false; SESSION_ONLY → session-scoped only; SAVE_LOCAL → durable.
   */
  allowsDurableArchive: boolean
  /** SESSION_ONLY archives must be purged when the transcript session closes. */
  purgeOnSessionEnd: boolean
  /** Soft-delete leaves a tombstone; hard delete removes resolvable evidence. */
  tombstoneOnDelete: boolean
  /** Age prune hint in days for SAVE_LOCAL (0 = disabled). Informational for VRS-269+. */
  retentionDays: number
}

export interface ArchiveVisibility {
  privacyClass: ArchivePrivacyClass
  /** May appear in Archive workspace lists / detail (local UI). */
  mayListLocally: boolean
  /** May be included in structured/lexical/semantic indexes. */
  mayIndex: boolean
  /** May be included in operator-initiated exports. */
  mayExport: boolean
  /** May be cited by generated assistant answers (later epics). */
  mayCiteInGeneratedAnswers: boolean
  /**
   * Honest encryption posture: this contract does **not** provide application-level
   * encryption. Device/OS or DB-at-rest encryption may exist outside the app.
   */
  reportsAppLevelEncryption: false
}

export interface ArchiveTombstone {
  tombstonedAt: string
  reason?: string | null
  /** Generation at which the tombstone was recorded. */
  deletionGeneration: number
}

/**
 * Optional reviewed participant stub for Epic 45 — id reference only, never free-text speaker name.
 */
export interface ArchiveReviewedParticipantRef {
  /** Stable local participant id once Epic 45 lands; opaque stub until then. */
  participantId: string
  /** Optional reviewed person link — never a model-inferred name string. */
  personId?: string | null
  reviewed: true
}

export interface ArchiveProvenance {
  featureId: 'service-archive'
  sourceTicket: 'VRS-267'
  /** Content / source hashes of projected sources when known. */
  sourceHashes: Record<string, string>
  /** Analysis run ids contributing to this archive projection. */
  analysisRunIds: string[]
}

/**
 * Canonical local archive aggregate keyed by `serviceRunId` (Epic 38 SoT).
 * Local-first: no account, network, or cloud provider is required.
 */
export interface ArchivedService {
  contractVersion: typeof ARCHIVE_CONTRACT_VERSION
  /** Source-of-truth identity — reuse Epic 38 service run id; do not invent a second id. */
  serviceRunId: string
  lifecycleState: ArchiveLifecycleState
  retention: ArchiveRetentionPolicy
  visibility: ArchiveVisibility
  /**
   * Monotonic generation bumped on tombstone/delete so derived stores can
   * invalidate without racing partial writes.
   */
  deletionGeneration: number
  evidenceRefs: ArchiveEvidenceRef[]
  provenance: ArchiveProvenance
  tombstone: ArchiveTombstone | null
  /** Extension point for Epic 45 — optional reviewed refs only. */
  reviewedParticipantRefs: ArchiveReviewedParticipantRef[]
  archivedAt: string
  finalizedAt: string | null
  reopenedAt: string | null
  /** Contract invariants — always local-first. */
  requiresAccount: false
  requiresNetwork: false
  requiresCloudProvider: false
  requiresSpeakerRecognition: false
}

export interface ArchiveCascadePlan {
  serviceRunId: string
  deletionGeneration: number
  targets: readonly ArchiveCascadeTarget[]
}

/**
 * Thin catalogue projection for the Archive workspace browse list (VRS-271).
 * All fields are already retained in Epic 38 — this projection never adds
 * inferred data. `title`/`startedAt`/`endedAt` come from the source-of-truth
 * `service_runs` row when it still exists; they are `null` for orphan archives.
 */
export interface ArchivedServiceSummary {
  serviceRunId: string
  lifecycleState: ArchiveLifecycleState
  deletionGeneration: number
  archivedAt: string
  finalizedAt: string | null
  reopenedAt: string | null
  /** Materialised from retention JSON so browse lists can filter without parsing. */
  retentionMode: TranscriptRetentionMode
  allowsDurableArchive: boolean
  tombstonedAt: string | null
  mayIndex: boolean
  mayExport: boolean
  /** Populated from `service_runs`; `null` when the run row is gone. */
  title: string | null
  startedAt: string | null
  endedAt: string | null
  runStatus: ServiceRunStatus | null
  /** Optional Service Review metadata (VRS-423). */
  series?: string | null
  serviceType?: string | null
  tags?: string[]
  /** Original service clock coordinates. Null keeps the corresponding media boundary. */
  trimStartMs?: number | null
  trimEndMs?: number | null
}

/** Shared by the archive header and main-process handout renderer. */
export function canExportReview(summary: ArchivedServiceSummary | null | undefined): boolean {
  return Boolean(
    summary?.mayExport &&
    summary.runStatus === 'ENDED' &&
    summary.endedAt &&
    !summary.tombstonedAt &&
    summary.lifecycleState !== 'TOMBSTONED' &&
    summary.lifecycleState !== 'DELETED'
  )
}
