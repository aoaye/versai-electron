/**
 * Zod schemas for local service archive contracts (VRS-267).
 */

import { z } from 'zod'
import { transcriptRetentionModeSchema } from '../serviceTranscript'
import {
  ARCHIVE_CASCADE_TARGETS,
  ARCHIVE_CONTRACT_VERSION,
  ARCHIVE_EVIDENCE_KINDS,
  ARCHIVE_LIFECYCLE_STATES,
  ARCHIVE_PRIVACY_CLASSES,
  type ArchivedService,
  type ArchiveCascadeTarget,
  type ArchiveEvidenceRef,
  type ArchiveRetentionPolicy,
  type ArchiveVisibility
} from './types'

const archiveDataLevelSchema = z.enum(['FACTUAL', 'INTERPRETED', 'SYNTHESIZED'])

export const archiveEvidenceRefSchema: z.ZodType<ArchiveEvidenceRef> = z
  .object({
    kind: z.enum(ARCHIVE_EVIDENCE_KINDS),
    id: z.string().min(1),
    dataLevel: archiveDataLevelSchema.optional(),
    version: z.number().int().nonnegative().optional(),
    analysisRunId: z.string().min(1).nullable().optional()
  })
  .strict()

export const archiveRetentionPolicySchema: z.ZodType<ArchiveRetentionPolicy> = z
  .object({
    transcriptRetentionMode: transcriptRetentionModeSchema,
    allowsDurableArchive: z.boolean(),
    purgeOnSessionEnd: z.boolean(),
    tombstoneOnDelete: z.boolean(),
    retentionDays: z.number().int().nonnegative()
  })
  .strict()

export const archiveVisibilitySchema: z.ZodType<ArchiveVisibility> = z
  .object({
    privacyClass: z.enum(ARCHIVE_PRIVACY_CLASSES),
    mayListLocally: z.boolean(),
    mayIndex: z.boolean(),
    mayExport: z.boolean(),
    mayCiteInGeneratedAnswers: z.boolean(),
    reportsAppLevelEncryption: z.literal(false)
  })
  .strict()

export const archiveTombstoneSchema = z
  .object({
    tombstonedAt: z.string().min(1),
    reason: z.string().nullable().optional(),
    deletionGeneration: z.number().int().nonnegative()
  })
  .strict()

export const archiveReviewedParticipantRefSchema = z
  .object({
    participantId: z.string().min(1),
    personId: z.string().min(1).nullable().optional(),
    reviewed: z.literal(true)
  })
  .strict()

export const archiveProvenanceSchema = z
  .object({
    featureId: z.literal('service-archive'),
    sourceTicket: z.literal('VRS-267'),
    sourceHashes: z.record(z.string(), z.string()),
    analysisRunIds: z.array(z.string().min(1))
  })
  .strict()

/**
 * Strict current-version schema — rejects unknown keys and wrong contractVersion.
 * Use {@link parseArchivedServiceForwardCompat} when reading possibly-newer payloads.
 */
export const archivedServiceSchema: z.ZodType<ArchivedService> = z
  .object({
    contractVersion: z.literal(ARCHIVE_CONTRACT_VERSION),
    serviceRunId: z.string().min(1),
    lifecycleState: z.enum(ARCHIVE_LIFECYCLE_STATES),
    retention: archiveRetentionPolicySchema,
    visibility: archiveVisibilitySchema,
    deletionGeneration: z.number().int().nonnegative(),
    evidenceRefs: z.array(archiveEvidenceRefSchema),
    provenance: archiveProvenanceSchema,
    tombstone: archiveTombstoneSchema.nullable(),
    reviewedParticipantRefs: z.array(archiveReviewedParticipantRefSchema),
    archivedAt: z.string().min(1),
    finalizedAt: z.string().min(1).nullable(),
    reopenedAt: z.string().min(1).nullable(),
    requiresAccount: z.literal(false),
    requiresNetwork: z.literal(false),
    requiresCloudProvider: z.literal(false),
    requiresSpeakerRecognition: z.literal(false)
  })
  .strict()

export const archiveCascadeTargetSchema = z.enum(ARCHIVE_CASCADE_TARGETS)

export const archiveCascadePlanSchema = z
  .object({
    serviceRunId: z.string().min(1),
    deletionGeneration: z.number().int().nonnegative(),
    targets: z.array(archiveCascadeTargetSchema).readonly()
  })
  .strict()

/**
 * Forward-compatible parse: requires current known fields + matching major contractVersion,
 * but allows unknown keys (future extensions) via passthrough after stripping into a
 * validated core. Unknown future contractVersion is rejected (caller must migrate).
 */
export function parseArchivedService(raw: unknown): ArchivedService {
  return archivedServiceSchema.parse(raw)
}

export function safeParseArchivedService(
  raw: unknown
): ReturnType<typeof archivedServiceSchema.safeParse> {
  return archivedServiceSchema.safeParse(raw)
}

export function parseArchivedServiceForwardCompat(raw: unknown): ArchivedService {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('ArchivedService must be an object')
  }
  const record = raw as Record<string, unknown>
  if (record.contractVersion !== ARCHIVE_CONTRACT_VERSION) {
    throw new Error(
      `Unsupported ARCHIVE_CONTRACT_VERSION: ${String(record.contractVersion)} (supported: ${ARCHIVE_CONTRACT_VERSION})`
    )
  }
  // Validate known shape; unknown keys are ignored (forward-compat strip).
  return archivedServiceSchema.parse(pickKnownArchivedServiceFields(record))
}

const KNOWN_ARCHIVED_SERVICE_KEYS = [
  'contractVersion',
  'serviceRunId',
  'lifecycleState',
  'retention',
  'visibility',
  'deletionGeneration',
  'evidenceRefs',
  'provenance',
  'tombstone',
  'reviewedParticipantRefs',
  'archivedAt',
  'finalizedAt',
  'reopenedAt',
  'requiresAccount',
  'requiresNetwork',
  'requiresCloudProvider',
  'requiresSpeakerRecognition'
] as const

function pickKnownArchivedServiceFields(record: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const key of KNOWN_ARCHIVED_SERVICE_KEYS) {
    if (key in record) out[key] = record[key]
  }
  return out
}

export function parseArchiveCascadeTargets(raw: unknown): ArchiveCascadeTarget[] {
  return z.array(archiveCascadeTargetSchema).parse(raw)
}

/**
 * Evidence refs must not smuggle model prose via unexpected string fields.
 * Strict schema already rejects unknown keys; this helper documents the invariant.
 */
export function assertEvidenceRefHasNoProseFields(ref: ArchiveEvidenceRef): void {
  const allowed = new Set(['kind', 'id', 'dataLevel', 'version', 'analysisRunId'])
  for (const key of Object.keys(ref)) {
    if (!allowed.has(key)) {
      throw new Error(`ArchiveEvidenceRef must not carry field "${key}" (no prose / extra payload)`)
    }
  }
}
