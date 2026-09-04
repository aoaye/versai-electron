/**
 * Reviewed identity contracts (VRS-277) — `SpeakerSuggestion`.
 *
 * Model output only. A suggestion **is never identity** — it names a
 * candidate `Person`, but only an explicit reviewer accept (which writes a
 * `SpeakerAssignment` with `source = 'suggestion_accepted'`) can turn it
 * into a real link.
 *
 * Suggestions attach to a `(serviceRun, diarizationRun, speakerCluster)`
 * triple. They automatically transition to `STALE` when the parent
 * diarization run is superseded (VRS-276 rerun) unless already `ACCEPTED`
 * or `REJECTED`.
 *
 * Suggestions are not versioned — they are the same shape whether they came
 * from a manual hint today or a recognition pass tomorrow (VRS-279/280).
 * `origin = 'recognition_pending'` is reserved for VRS-280; the only writer
 * today is `origin = 'manual_hint'`.
 */

import { z } from 'zod'

export const SUGGESTION_STATUSES = ['PENDING', 'ACCEPTED', 'REJECTED', 'STALE'] as const
export type SuggestionStatus = (typeof SUGGESTION_STATUSES)[number]

export const SUGGESTION_ORIGINS = ['manual_hint', 'recognition_pending'] as const
export type SuggestionOrigin = (typeof SUGGESTION_ORIGINS)[number]

/**
 * Enumerated reject reasons — never free text prose. Reviewer notes belong
 * on `SpeakerAssignment.reviewerNoteExcerpt`, not here.
 */
export const SUGGESTION_REJECT_REASONS = [
  'wrong_person',
  'ambiguous',
  'not_a_person',
  'stale',
  'other'
] as const
export type SuggestionRejectReason = (typeof SUGGESTION_REJECT_REASONS)[number]

export interface SpeakerSuggestion {
  readonly id: string
  /** FK → `service_runs.id`; cascade on delete. */
  readonly serviceRunId: string
  /** FK → `diarization_runs.id`; cascade on delete. */
  readonly diarizationRunId: string
  /** FK → `speaker_clusters.id`; cascade on delete. */
  readonly speakerClusterId: string
  /** FK → `persons.id`; cascade on delete. */
  readonly suggestedPersonId: string
  readonly origin: SuggestionOrigin
  /** 0..1 recognition confidence; null when `origin === 'manual_hint'`. */
  readonly confidence: number | null
  /**
   * VRS-279 profile id pinned at suggestion time so reruns can invalidate
   * suggestions from a stale recognition profile. Null when `origin ===
   * 'manual_hint'`.
   */
  readonly profileVersion: string | null
  readonly status: SuggestionStatus
  /**
   * FK → `speaker_assignments.id`; SET NULL on delete. Set on accept only.
   * The repository writes this in the same transaction that inserts the
   * assignment so callers never observe a partially-accepted suggestion.
   */
  readonly acceptedAssignmentId: string | null
  readonly rejectedReason: SuggestionRejectReason | null
  readonly createdAt: Date
  readonly resolvedAt: Date | null
}

export const suggestionStatusSchema = z.enum(SUGGESTION_STATUSES)
export const suggestionOriginSchema = z.enum(SUGGESTION_ORIGINS)
export const suggestionRejectReasonSchema = z.enum(SUGGESTION_REJECT_REASONS)

/**
 * `.strict()` blocks rogue fields (including a stray `displayName` that
 * would smuggle identity in through the suggestion path). superRefine
 * covers status transitions.
 */
export const speakerSuggestionSchema = z
  .object({
    id: z.string().min(1),
    serviceRunId: z.string().min(1),
    diarizationRunId: z.string().min(1),
    speakerClusterId: z.string().min(1),
    suggestedPersonId: z.string().min(1),
    origin: suggestionOriginSchema,
    confidence: z.number().min(0).max(1).nullable(),
    profileVersion: z.string().min(1).nullable(),
    status: suggestionStatusSchema,
    acceptedAssignmentId: z.string().min(1).nullable(),
    rejectedReason: suggestionRejectReasonSchema.nullable(),
    createdAt: z.date(),
    resolvedAt: z.date().nullable()
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.origin === 'manual_hint') {
      if (value.confidence !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'manual_hint suggestions must have null confidence',
          path: ['confidence']
        })
      }
      if (value.profileVersion !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'manual_hint suggestions must have null profileVersion',
          path: ['profileVersion']
        })
      }
    }
    if (value.origin === 'recognition_pending' && value.profileVersion === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'recognition_pending suggestions must record a profileVersion',
        path: ['profileVersion']
      })
    }
    if (value.status === 'ACCEPTED') {
      if (value.acceptedAssignmentId === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'ACCEPTED suggestions must record acceptedAssignmentId',
          path: ['acceptedAssignmentId']
        })
      }
      if (value.resolvedAt === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'ACCEPTED suggestions must record resolvedAt',
          path: ['resolvedAt']
        })
      }
    }
    if (value.status === 'REJECTED') {
      if (value.rejectedReason === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'REJECTED suggestions must record rejectedReason',
          path: ['rejectedReason']
        })
      }
      if (value.resolvedAt === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'REJECTED suggestions must record resolvedAt',
          path: ['resolvedAt']
        })
      }
    }
    if (value.status === 'PENDING') {
      if (value.acceptedAssignmentId !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'PENDING suggestions must not carry acceptedAssignmentId',
          path: ['acceptedAssignmentId']
        })
      }
      if (value.rejectedReason !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'PENDING suggestions must not carry rejectedReason',
          path: ['rejectedReason']
        })
      }
      if (value.resolvedAt !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'PENDING suggestions must have null resolvedAt',
          path: ['resolvedAt']
        })
      }
    }
    if (value.status === 'STALE') {
      // Stale suggestions retain their acceptance metadata only when they
      // were previously ACCEPTED; a stale PENDING has neither.
      if (value.acceptedAssignmentId !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'STALE suggestions must not carry acceptedAssignmentId',
          path: ['acceptedAssignmentId']
        })
      }
    }
  })
