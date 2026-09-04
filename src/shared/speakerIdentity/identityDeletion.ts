/**
 * Reviewed identity contracts (VRS-277) — `IdentityDeletionGeneration`.
 *
 * Mirrors the VRS-267 `deletionGeneration` pattern
 * (`src/shared/serviceArchive/policy.ts` `nextDeletionGeneration`) but scoped
 * to identity artifacts. Every write is monotonic per `scopeId` so downstream
 * stores can invalidate on their next read without racing partial writes.
 *
 * Cascade targets are an allowlisted enum that names every derivative that
 * must be re-checked (or purged) when an identity artifact goes away —
 * including biometric derivatives that don't have tables yet (VRS-280
 * templates, VRS-281 adaptation profiles, VRS-283 graph edges). Reserving
 * the target names now means the future ticket only has to plug in the
 * concrete purge action; the bookkeeping is already in place.
 */

import { z } from 'zod'

export const DELETION_SCOPES = ['PERSON', 'PARTICIPANT', 'CONSENT'] as const
export type DeletionScope = (typeof DELETION_SCOPES)[number]

/**
 * All future biometric-derivative and graph derivative stores that must
 * re-check identity deletion generations before serving results. Rows in
 * this enum with `voice_` / `speaker_` / `graph_` prefixes are placeholders
 * for tables that later tickets add — recording the target here makes the
 * cascade contract complete now, so no ticket can silently forget a
 * derivative store.
 */
export const IDENTITY_CASCADE_TARGETS = [
  'service_participants',
  'speaker_assignments',
  'speaker_suggestions',
  'voice_enrollment_consents',
  // Reserved — tables added by later tickets. Present here so the cascade
  // contract is complete from day one; the invariant test asserts the
  // manifest is non-empty.
  'voice_biometric_templates',
  'speaker_adaptation_profiles',
  'graph_person_edges',
  'archive_participant_refs',
  'archive_search_participant_indexes'
] as const
export type IdentityCascadeTarget = (typeof IDENTITY_CASCADE_TARGETS)[number]

/**
 * Enumerated reasons — never free text prose. Consumers pattern-match on
 * this so downstream logic never depends on a natural-language description.
 */
export const IDENTITY_DELETION_REASONS = [
  'person_tombstoned',
  'person_deleted',
  'person_merged',
  'person_split',
  'participant_purged',
  'consent_revoked',
  'consent_expired',
  'service_run_deleted'
] as const
export type IdentityDeletionReason = (typeof IDENTITY_DELETION_REASONS)[number]

export interface IdentityDeletionGeneration {
  readonly id: string
  readonly scope: DeletionScope
  /**
   * Polymorphic id keyed by scope:
   *   - `PERSON`      → `persons.id`
   *   - `PARTICIPANT` → `service_participants.id`
   *   - `CONSENT`     → `voice_enrollment_consents.id`
   *
   * Left as a plain string (not a FK) because the scoped row may already be
   * deleted at the time this generation is written — the whole point is to
   * survive as a durable purge marker.
   */
  readonly scopeId: string
  /** Monotonic per `(scope, scopeId)`. Starts at 1 for the first bump. */
  readonly generation: number
  readonly cascadeTargets: readonly IdentityCascadeTarget[]
  readonly reason: IdentityDeletionReason
  readonly createdAt: Date
}

export const deletionScopeSchema = z.enum(DELETION_SCOPES)
export const identityCascadeTargetSchema = z.enum(IDENTITY_CASCADE_TARGETS)
export const identityDeletionReasonSchema = z.enum(IDENTITY_DELETION_REASONS)

export const identityDeletionGenerationSchema = z
  .object({
    id: z.string().min(1),
    scope: deletionScopeSchema,
    scopeId: z.string().min(1),
    generation: z.number().int().positive(),
    cascadeTargets: z.array(identityCascadeTargetSchema).min(1),
    reason: identityDeletionReasonSchema,
    createdAt: z.date()
  })
  .strict()

/**
 * Deterministic next-generation calculation. Mirrors
 * `nextDeletionGeneration` in `src/shared/serviceArchive/policy.ts:215`
 * so downstream consumers reuse one mental model.
 */
export function nextIdentityDeletionGeneration(current: number): number {
  if (!Number.isInteger(current) || current < 0) {
    throw new Error(`identity deletionGeneration must be a non-negative integer, got ${current}`)
  }
  return current + 1
}

/**
 * Complete cascade target list. Always returns the full enum so callers
 * cannot omit a future derived store — matches VRS-267
 * `cascadeTargetsForDelete()` intent.
 */
export function identityCascadeTargets(): readonly IdentityCascadeTarget[] {
  return IDENTITY_CASCADE_TARGETS
}
