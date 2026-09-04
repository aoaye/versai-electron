/**
 * Reviewed identity contracts (VRS-277) — `ServiceParticipant`.
 *
 * The join between a `service_runs` row and (optionally) a `Person`. A
 * participant may be fully anonymous (`kind = 'ANONYMOUS'`, `personId =
 * null`) or linked to a person (`kind = 'PERSON_LINKED'`, `personId != null`).
 *
 * `ArchiveReviewedParticipantRef.participantId` (VRS-267 `types.ts:142`)
 * points at rows of this table. Historical archive refs stay resolvable
 * through hard-delete of a person (`personId` is `SET NULL` and `kind` is
 * flipped back to `ANONYMOUS`).
 *
 * `displayLabel` deliberately refuses anything that looks like an anonymous
 * diarization cluster label (`unknown | speaker_* | cluster_*`) so reviewers
 * cannot accidentally disguise an anonymous participant as a VRS-276 cluster.
 */

import { z } from 'zod'

export const PARTICIPANT_KINDS = ['ANONYMOUS', 'PERSON_LINKED'] as const
export type ParticipantKind = (typeof PARTICIPANT_KINDS)[number]

export interface ServiceParticipant {
  readonly id: string
  /** FK → `service_runs.id`; cascade on delete. */
  readonly serviceRunId: string
  readonly kind: ParticipantKind
  /** NN when `kind === 'PERSON_LINKED'`; FK → `persons.id`; SET NULL on hard delete. */
  readonly personId: string | null
  /**
   * Operator label ("Participant A", "Guest 1"). Also used when a person is
   * later linked so the reviewer keeps a stable local shorthand.
   *
   * Refuses labels that match `/^(unknown|speaker_[a-z0-9_]+|cluster_[a-z0-9_]+)$/`
   * (the same regex as `anonymousClusterLabelSchema` in
   * `src/shared/speakerDiarization/diarizationRun.ts`) so anonymous
   * participants never masquerade as diarization clusters.
   */
  readonly displayLabel: string
  readonly createdAt: Date
  readonly updatedAt: Date
}

export const participantKindSchema = z.enum(PARTICIPANT_KINDS)

/**
 * Regex mirrored from `anonymousClusterLabelSchema` — kept literal here (not
 * imported) so the invariant test can grep-check both files independently
 * and so cluster-label vocabulary is never coupled to identity semantics.
 */
const CLUSTER_LABEL_COLLISION_REGEX = /^(unknown|speaker_[a-z0-9_]+|cluster_[a-z0-9_]+)$/u

export const participantDisplayLabelSchema = z
  .string()
  .min(1, 'Participant display label is required')
  .max(120, 'Participant display label is at most 120 chars')
  .regex(/^[^\r\n]+$/u, 'Participant display label must not contain line breaks')
  .refine(
    (label) => !CLUSTER_LABEL_COLLISION_REGEX.test(label),
    'Participant display label must not collide with anonymous cluster labels (unknown | speaker_* | cluster_*)'
  )

/**
 * Zod schema for the persisted row. `.strict()` blocks any rogue key from
 * slipping past the contract boundary. Kind/personId refinement is enforced
 * as a superRefine so both directions are covered.
 */
export const serviceParticipantSchema = z
  .object({
    id: z.string().min(1),
    serviceRunId: z.string().min(1),
    kind: participantKindSchema,
    personId: z.string().min(1).nullable(),
    displayLabel: participantDisplayLabelSchema,
    createdAt: z.date(),
    updatedAt: z.date()
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.kind === 'PERSON_LINKED' && value.personId === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'PERSON_LINKED participant must have a non-null personId',
        path: ['personId']
      })
    }
    if (value.kind === 'ANONYMOUS' && value.personId !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'ANONYMOUS participant must have a null personId',
        path: ['personId']
      })
    }
  })

/**
 * Guard used by the repository (defense in depth against test-only casts).
 * Throws when the operator-supplied label would collide with the anonymous
 * cluster label vocabulary from VRS-276.
 */
export function assertParticipantDisplayLabel(label: string): void {
  const parsed = participantDisplayLabelSchema.safeParse(label)
  if (!parsed.success) {
    throw new Error(
      `Participant display label "${label}" is invalid (must not be empty, exceed 120 chars, contain line breaks, or match unknown|speaker_*|cluster_*)`
    )
  }
}
