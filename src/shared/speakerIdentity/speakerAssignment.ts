/**
 * Reviewed identity contracts (VRS-277) — `SpeakerAssignment`.
 *
 * Append-only reviewer link between an anonymous VRS-276 `speaker_cluster` /
 * `speaker_turn` and a `ServiceParticipant`. Corrections never mutate the
 * original row — they insert a new assignment with `supersedesAssignmentId`
 * pointing at it, so historical citations remain resolvable and the
 * supersession chain is walkable in either direction.
 *
 * `source = 'reviewer'` means an operator picked it directly in the review
 * UI; `source = 'suggestion_accepted'` means it was created inside the
 * transactional accept-suggestion flow (see `speakerSuggestion.ts` and the
 * repository).
 *
 * Assignments FK the diarization run, service run, and service participant
 * (all cascade on delete). Cluster and turn FKs are `SET NULL` on delete so
 * an assignment shell can outlive a stale evidence row without breaking the
 * historical chain.
 */

import { z } from 'zod'

export const ASSIGNMENT_SOURCES = ['reviewer', 'suggestion_accepted'] as const
export type AssignmentSource = (typeof ASSIGNMENT_SOURCES)[number]

/**
 * `CLUSTER` — assignment applies to every turn in a cluster within a run
 *   (the reviewer said "this cluster is Bob").
 * `TURN`    — assignment applies to a single turn (the reviewer overrode
 *   one turn in an otherwise-correct cluster).
 */
export const ASSIGNMENT_SCOPES = ['CLUSTER', 'TURN'] as const
export type AssignmentScope = (typeof ASSIGNMENT_SCOPES)[number]

export interface SpeakerAssignment {
  readonly id: string
  /** FK → `service_runs.id`; cascade on delete. */
  readonly serviceRunId: string
  /** FK → `diarization_runs.id`; cascade on delete. */
  readonly diarizationRunId: string
  /** FK → `service_participants.id`; cascade on delete. */
  readonly serviceParticipantId: string
  readonly scope: AssignmentScope
  /** NN when `scope === 'CLUSTER'`; FK → `speaker_clusters.id`; SET NULL on delete. */
  readonly speakerClusterId: string | null
  /** NN when `scope === 'TURN'`; FK → `speaker_turns.id`; SET NULL on delete. */
  readonly speakerTurnId: string | null
  readonly source: AssignmentSource
  /** FK → `speaker_suggestions.id`; SET NULL on delete. Set on accept only. */
  readonly acceptedFromSuggestionId: string | null
  /**
   * FK → `speaker_assignments.id` (this same table). Append-only correction
   * chain — corrections never mutate the original, they insert a new row.
   */
  readonly supersedesAssignmentId: string | null
  /**
   * Short reviewer note excerpt (≤200 chars). Not repeated transcript prose —
   * intentionally capped so it cannot leak long factual content into an
   * identity row.
   */
  readonly reviewerNoteExcerpt: string | null
  readonly createdAt: Date
}

export const assignmentSourceSchema = z.enum(ASSIGNMENT_SOURCES)
export const assignmentScopeSchema = z.enum(ASSIGNMENT_SCOPES)

/**
 * `.strict()` blocks rogue fields; superRefine enforces the scope/id
 * invariant in both directions so a `CLUSTER` assignment can never carry a
 * `speakerTurnId` and vice versa.
 *
 * The `suggestion_accepted` source requires an `acceptedFromSuggestionId`;
 * the `reviewer` source forbids it (so an accepted suggestion is always
 * traceable to its source).
 */
export const speakerAssignmentSchema = z
  .object({
    id: z.string().min(1),
    serviceRunId: z.string().min(1),
    diarizationRunId: z.string().min(1),
    serviceParticipantId: z.string().min(1),
    scope: assignmentScopeSchema,
    speakerClusterId: z.string().min(1).nullable(),
    speakerTurnId: z.string().min(1).nullable(),
    source: assignmentSourceSchema,
    acceptedFromSuggestionId: z.string().min(1).nullable(),
    supersedesAssignmentId: z.string().min(1).nullable(),
    reviewerNoteExcerpt: z.string().max(200).nullable(),
    createdAt: z.date()
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.scope === 'CLUSTER') {
      if (value.speakerClusterId === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'CLUSTER assignment must have a non-null speakerClusterId',
          path: ['speakerClusterId']
        })
      }
      if (value.speakerTurnId !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'CLUSTER assignment must have a null speakerTurnId',
          path: ['speakerTurnId']
        })
      }
    }
    if (value.scope === 'TURN') {
      if (value.speakerTurnId === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'TURN assignment must have a non-null speakerTurnId',
          path: ['speakerTurnId']
        })
      }
    }
    if (value.source === 'suggestion_accepted' && value.acceptedFromSuggestionId === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'suggestion_accepted assignments must record acceptedFromSuggestionId',
        path: ['acceptedFromSuggestionId']
      })
    }
    if (value.source === 'reviewer' && value.acceptedFromSuggestionId !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'reviewer-source assignments must not carry acceptedFromSuggestionId',
        path: ['acceptedFromSuggestionId']
      })
    }
  })
