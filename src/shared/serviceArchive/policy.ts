/**
 * Archive lifecycle transitions, retention mapping, and deletion cascade (VRS-267).
 */

import {
  DEFAULT_TRANSCRIPT_RETENTION_DAYS,
  type TranscriptRetentionMode
} from '../serviceTranscript'
import type {
  ArchivedService,
  ArchiveCascadePlan,
  ArchiveCascadeTarget,
  ArchiveEvidenceRef,
  ArchiveLifecycleState,
  ArchiveProvenance,
  ArchiveRetentionPolicy,
  ArchiveReviewedParticipantRef,
  ArchiveVisibility
} from './types'
import {
  ARCHIVE_CASCADE_TARGETS,
  ARCHIVE_CONTRACT_VERSION,
  ARCHIVE_UNDERSTANDING_CASCADE_TARGETS
} from './types'

/** Honest encryption posture — never claim app-level encryption from this contract. */
export const ARCHIVE_ENCRYPTION_HONESTY = {
  reportsAppLevelEncryption: false as const,
  mayRelyOnDeviceOrDatabaseEncryption: true as const,
  note: 'VersAI does not provide application-level encryption for archive records in VRS-267. Device/OS disk encryption or SQLite/OS at-rest protections may exist outside the app and must be reported honestly — never implied as app crypto.'
} as const

export function archiveReportsAppLevelEncryption(): false {
  return ARCHIVE_ENCRYPTION_HONESTY.reportsAppLevelEncryption
}

export function retentionPolicyFromTranscriptMode(
  mode: TranscriptRetentionMode,
  retentionDays: number = DEFAULT_TRANSCRIPT_RETENTION_DAYS
): ArchiveRetentionPolicy {
  switch (mode) {
    case 'OFF':
      return {
        transcriptRetentionMode: 'OFF',
        allowsDurableArchive: false,
        purgeOnSessionEnd: false,
        tombstoneOnDelete: true,
        retentionDays: 0
      }
    case 'SESSION_ONLY':
      return {
        transcriptRetentionMode: 'SESSION_ONLY',
        allowsDurableArchive: false,
        purgeOnSessionEnd: true,
        tombstoneOnDelete: true,
        retentionDays: 0
      }
    case 'SAVE_LOCAL':
      return {
        transcriptRetentionMode: 'SAVE_LOCAL',
        allowsDurableArchive: true,
        purgeOnSessionEnd: false,
        tombstoneOnDelete: true,
        retentionDays
      }
    default: {
      const _exhaustive: never = mode
      throw new Error(`Unknown TranscriptRetentionMode: ${String(_exhaustive)}`)
    }
  }
}

export function defaultArchiveVisibility(
  overrides?: Partial<Omit<ArchiveVisibility, 'reportsAppLevelEncryption'>>
): ArchiveVisibility {
  return {
    privacyClass: 'LOCAL_DEVICE',
    mayListLocally: true,
    mayIndex: true,
    mayExport: true,
    mayCiteInGeneratedAnswers: false,
    ...overrides,
    // Force honesty — callers cannot override to claim app encryption.
    reportsAppLevelEncryption: false
  }
}

export interface ArchiveServiceInput {
  serviceRunId: string
  retentionMode: TranscriptRetentionMode
  evidenceRefs?: ArchiveEvidenceRef[]
  provenance?: Partial<ArchiveProvenance>
  reviewedParticipantRefs?: ArchiveReviewedParticipantRef[]
  visibility?: Partial<Omit<ArchiveVisibility, 'reportsAppLevelEncryption'>>
  retentionDays?: number
  archivedAt?: string
}

export class ArchiveTransitionError extends Error {
  readonly code = 'ARCHIVE_TRANSITION_INVALID' as const
  constructor(
    readonly from: ArchiveLifecycleState | null,
    readonly action: string,
    message: string
  ) {
    super(message)
    this.name = 'ArchiveTransitionError'
  }
}

/**
 * Create a DRAFT archive aggregate. Local-first invariants are fixed.
 * OFF retention is allowed as a draft marker but `allowsDurableArchive` is false.
 */
export function archiveService(input: ArchiveServiceInput): ArchivedService {
  if (!input.serviceRunId.trim()) {
    throw new ArchiveTransitionError(null, 'archive', 'serviceRunId is required')
  }
  const now = input.archivedAt ?? new Date().toISOString()
  return {
    contractVersion: ARCHIVE_CONTRACT_VERSION,
    serviceRunId: input.serviceRunId,
    lifecycleState: 'DRAFT',
    retention: retentionPolicyFromTranscriptMode(input.retentionMode, input.retentionDays),
    visibility: defaultArchiveVisibility(input.visibility),
    deletionGeneration: 0,
    evidenceRefs: input.evidenceRefs ?? [],
    provenance: {
      featureId: 'service-archive',
      sourceTicket: 'VRS-267',
      sourceHashes: input.provenance?.sourceHashes ?? {},
      analysisRunIds: input.provenance?.analysisRunIds ?? []
    },
    tombstone: null,
    reviewedParticipantRefs: input.reviewedParticipantRefs ?? [],
    archivedAt: now,
    finalizedAt: null,
    reopenedAt: null,
    requiresAccount: false,
    requiresNetwork: false,
    requiresCloudProvider: false,
    requiresSpeakerRecognition: false
  }
}

export function finalizeArchive(
  archive: ArchivedService,
  finalizedAt: string = new Date().toISOString()
): ArchivedService {
  assertTransition(archive, 'finalize', ['DRAFT', 'REOPENED'])
  return {
    ...archive,
    lifecycleState: 'FINALIZED',
    finalizedAt,
    reopenedAt: archive.lifecycleState === 'REOPENED' ? archive.reopenedAt : null
  }
}

export function reopenArchive(
  archive: ArchivedService,
  reopenedAt: string = new Date().toISOString()
): ArchivedService {
  assertTransition(archive, 'reopen', ['FINALIZED'])
  return {
    ...archive,
    lifecycleState: 'REOPENED',
    reopenedAt
  }
}

/**
 * Soft-delete: mark TOMBSTONED and bump deletionGeneration for derived invalidation.
 */
export function tombstoneArchive(
  archive: ArchivedService,
  options?: { reason?: string | null; tombstonedAt?: string }
): ArchivedService {
  assertTransition(archive, 'tombstone', ['DRAFT', 'FINALIZED', 'REOPENED'])
  const deletionGeneration = nextDeletionGeneration(archive.deletionGeneration)
  const tombstonedAt = options?.tombstonedAt ?? new Date().toISOString()
  return {
    ...archive,
    lifecycleState: 'TOMBSTONED',
    deletionGeneration,
    tombstone: {
      tombstonedAt,
      reason: options?.reason ?? null,
      deletionGeneration
    }
  }
}

/**
 * Hard-delete terminal state: bump deletionGeneration and attach cascade plan metadata
 * via {@link cascadeTargetsForDelete}. Evidence refs are cleared — ids are no longer resolvable.
 */
export function deleteArchive(archive: ArchivedService): ArchivedService {
  assertTransition(archive, 'delete', ['DRAFT', 'FINALIZED', 'REOPENED', 'TOMBSTONED'])
  const deletionGeneration = nextDeletionGeneration(archive.deletionGeneration)
  const tombstonedAt = archive.tombstone?.tombstonedAt ?? new Date().toISOString()
  return {
    ...archive,
    lifecycleState: 'DELETED',
    deletionGeneration,
    evidenceRefs: [],
    reviewedParticipantRefs: [],
    tombstone: {
      tombstonedAt,
      reason: archive.tombstone?.reason ?? 'deleted',
      deletionGeneration
    }
  }
}

export function nextDeletionGeneration(current: number): number {
  if (!Number.isInteger(current) || current < 0) {
    throw new Error(`deletionGeneration must be a non-negative integer, got ${current}`)
  }
  return current + 1
}

/**
 * Deterministic, complete cascade target list for a delete/tombstone generation.
 * Always returns the full enum — even when stores are empty — so callers cannot
 * omit a future derived store.
 */
export function cascadeTargetsForDelete(): readonly ArchiveCascadeTarget[] {
  return ARCHIVE_CASCADE_TARGETS
}

export function buildCascadePlan(
  serviceRunId: string,
  deletionGeneration: number
): ArchiveCascadePlan {
  return {
    serviceRunId,
    deletionGeneration,
    targets: cascadeTargetsForDelete()
  }
}

/** Understanding purge subset (VRS-226) — used by tests to prove seed coverage. */
export function understandingCascadeTargets(): readonly ArchiveCascadeTarget[] {
  return ARCHIVE_UNDERSTANDING_CASCADE_TARGETS
}

export function isTerminalLifecycle(state: ArchiveLifecycleState): boolean {
  return state === 'DELETED'
}

function assertTransition(
  archive: ArchivedService,
  action: string,
  allowedFrom: ArchiveLifecycleState[]
): void {
  if (archive.lifecycleState === 'DELETED') {
    throw new ArchiveTransitionError(
      archive.lifecycleState,
      action,
      `Cannot ${action} a DELETED archive`
    )
  }
  if (!allowedFrom.includes(archive.lifecycleState)) {
    throw new ArchiveTransitionError(
      archive.lifecycleState,
      action,
      `Cannot ${action} from ${archive.lifecycleState} (allowed: ${allowedFrom.join(', ')})`
    )
  }
}
