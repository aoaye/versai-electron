/**
 * Reviewed speaker identity persistence (VRS-277).
 *
 * Identity lives in six tables added by migration `0036_speaker_identity`:
 *   - `persons`                        — reviewer-confirmed people
 *   - `service_participants`           — per-run join to a person (or anonymous)
 *   - `speaker_suggestions`            — model output only, never identity
 *   - `speaker_assignments`            — append-only cluster/turn ↔ participant links
 *   - `voice_enrollment_consents`      — pre-biometric consent bookkeeping
 *   - `identity_deletion_generations`  — monotonic invalidation markers
 *
 * VRS-276 anonymous evidence (`speaker_clusters`, `speaker_turns`) is never
 * mutated — identity attaches via `speaker_assignments`, which FK the
 * anonymous rows and `SET NULL` on delete so the historical assignment
 * chain outlives stale evidence.
 *
 * The repository never writes prose transcript into identity fields; it
 * pipes every partial input through `assertNoForbiddenIdentityField` before
 * insertion so no caller can smuggle a sensitive-trait or biometric field
 * past the Zod `.strict()` barrier via an `unknown` cast.
 */

import {
  directoryChangeSchema,
  type DirectoryChange,
  type DirectoryPerson
} from '../../shared/speakerIdentity/directory'
import { randomUUID } from 'crypto'
import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { getDb } from '../db'
import { requireSpeakerReviewContext } from './speakerReviewContext'
import {
  diarizationRuns,
  identityDeletionGenerations,
  persons,
  serviceParticipants,
  speakerAssignments,
  speakerClusters,
  speakerTurns,
  speakerSuggestions,
  voiceEnrollmentConsents
} from '../schema'
import {
  IDENTITY_CASCADE_TARGETS,
  PERSON_ROLE_ALLOWLIST,
  assertNoForbiddenIdentityField,
  assertParticipantDisplayLabel,
  nextIdentityDeletionGeneration,
  personDisplayNameSchema,
  personRoleSchema,
  resolveClusterAssignment,
  type ReviewClusterIdentityInput,
  type AssignmentScope,
  type AssignmentSource,
  type ConsentStatus,
  type DeletionScope,
  type EnrollmentPurpose,
  type IdentityCascadeTarget,
  type IdentityDeletionGeneration,
  type IdentityDeletionReason,
  type ParticipantKind,
  type Person,
  type PersonRole,
  type PersonStatus,
  type ServiceParticipant,
  type SpeakerAssignment,
  type SpeakerSuggestion,
  type SuggestionOrigin,
  type SuggestionRejectReason,
  type SuggestionStatus,
  type VoiceEnrollmentConsent
} from '../../shared/speakerIdentity'

// ---------- Row → contract mappers ----------

function mapPerson(row: typeof persons.$inferSelect): Person {
  return {
    id: row.id,
    displayName: row.displayName,
    role: row.role as PersonRole,
    pronounsHint: row.pronounsHint ?? null,
    notes: row.notes ?? null,
    status: row.status as PersonStatus,
    deletionGeneration: row.deletionGeneration,
    mergedIntoPersonId: row.mergedIntoPersonId ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  }
}

function mapParticipant(row: typeof serviceParticipants.$inferSelect): ServiceParticipant {
  return {
    id: row.id,
    serviceRunId: row.serviceRunId,
    kind: row.kind as ParticipantKind,
    personId: row.personId ?? null,
    displayLabel: row.displayLabel,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  }
}

function mapAssignment(row: typeof speakerAssignments.$inferSelect): SpeakerAssignment {
  return {
    id: row.id,
    serviceRunId: row.serviceRunId,
    diarizationRunId: row.diarizationRunId,
    serviceParticipantId: row.serviceParticipantId,
    scope: row.scope as AssignmentScope,
    speakerClusterId: row.speakerClusterId ?? null,
    speakerTurnId: row.speakerTurnId ?? null,
    source: row.source as AssignmentSource,
    acceptedFromSuggestionId: row.acceptedFromSuggestionId ?? null,
    supersedesAssignmentId: row.supersedesAssignmentId ?? null,
    reviewerNoteExcerpt: row.reviewerNoteExcerpt ?? null,
    createdAt: row.createdAt
  }
}

function mapSuggestion(row: typeof speakerSuggestions.$inferSelect): SpeakerSuggestion {
  return {
    id: row.id,
    serviceRunId: row.serviceRunId,
    diarizationRunId: row.diarizationRunId,
    speakerClusterId: row.speakerClusterId,
    suggestedPersonId: row.suggestedPersonId,
    origin: row.origin as SuggestionOrigin,
    confidence: row.confidence ?? null,
    profileVersion: row.profileVersion ?? null,
    status: row.status as SuggestionStatus,
    acceptedAssignmentId: row.acceptedAssignmentId ?? null,
    rejectedReason: (row.rejectedReason as SuggestionRejectReason | null) ?? null,
    createdAt: row.createdAt,
    resolvedAt: row.resolvedAt ?? null
  }
}

function mapConsent(row: typeof voiceEnrollmentConsents.$inferSelect): VoiceEnrollmentConsent {
  return {
    id: row.id,
    personId: row.personId,
    purpose: row.purpose as EnrollmentPurpose,
    status: row.status as ConsentStatus,
    profileVersion: row.profileVersion,
    grantedAt: row.grantedAt,
    revokedAt: row.revokedAt ?? null,
    expiresAt: row.expiresAt ?? null,
    deletionGenerationOnRevoke: row.deletionGenerationOnRevoke ?? null,
    createdAt: row.createdAt
  }
}

function mapDeletionGeneration(
  row: typeof identityDeletionGenerations.$inferSelect
): IdentityDeletionGeneration {
  let cascadeTargets: IdentityCascadeTarget[] = []
  try {
    const parsed = JSON.parse(row.cascadeTargetsJson) as unknown
    if (Array.isArray(parsed)) {
      const allow = new Set<string>(IDENTITY_CASCADE_TARGETS)
      cascadeTargets = parsed.filter(
        (value): value is IdentityCascadeTarget => typeof value === 'string' && allow.has(value)
      )
    }
  } catch {
    cascadeTargets = []
  }
  return {
    id: row.id,
    scope: row.scope as DeletionScope,
    scopeId: row.scopeId,
    generation: row.generation,
    cascadeTargets,
    reason: row.reason as IdentityDeletionReason,
    createdAt: row.createdAt
  }
}

// ---------- Deletion generation helpers ----------

type IdentityTx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0]

type IdentityDb = Pick<IdentityTx, 'select' | 'insert' | 'update'>

function currentGenerationForScope(tx: IdentityTx, scope: DeletionScope, scopeId: string): number {
  const row = tx
    .select({ generation: identityDeletionGenerations.generation })
    .from(identityDeletionGenerations)
    .where(
      and(
        eq(identityDeletionGenerations.scope, scope),
        eq(identityDeletionGenerations.scopeId, scopeId)
      )
    )
    .orderBy(desc(identityDeletionGenerations.generation))
    .get()
  return row?.generation ?? 0
}

function bumpDeletionGeneration(
  tx: IdentityTx,
  input: {
    scope: DeletionScope
    scopeId: string
    reason: IdentityDeletionReason
    cascadeTargets?: readonly IdentityCascadeTarget[]
  },
  now: Date
): number {
  const current = currentGenerationForScope(tx, input.scope, input.scopeId)
  const next = nextIdentityDeletionGeneration(current)
  tx.insert(identityDeletionGenerations)
    .values({
      id: randomUUID(),
      scope: input.scope,
      scopeId: input.scopeId,
      generation: next,
      cascadeTargetsJson: JSON.stringify(input.cascadeTargets ?? IDENTITY_CASCADE_TARGETS),
      reason: input.reason,
      createdAt: now
    })
    .run()
  return next
}

// ---------- Person ----------

export interface CreatePersonInput {
  displayName: string
  role?: PersonRole
  pronounsHint?: string | null
  notes?: string | null
}

export interface UpdatePersonInput {
  displayName?: string
  role?: PersonRole
  pronounsHint?: string | null
  notes?: string | null
}

function normalizeDisplayName(raw: string): string {
  const trimmed = raw.trim()
  const parsed = personDisplayNameSchema.safeParse(trimmed)
  if (!parsed.success) {
    throw new Error(`Person display name is invalid (empty, >120 chars, or contains a line break)`)
  }
  return parsed.data
}

/**
 * Create a new reviewer-confirmed person. Duplicate `displayName` is legal —
 * merge is a distinct explicit action.
 */
export async function createPerson(input: CreatePersonInput): Promise<Person> {
  return createPersonSync(getDb(), input)
}

function createPersonSync(db: IdentityDb, input: CreatePersonInput): Person {
  assertNoForbiddenIdentityField(input as unknown as Record<string, unknown>)
  const displayName = normalizeDisplayName(input.displayName)
  const role = personRoleSchema.parse(input.role ?? 'unspecified')
  const id = randomUUID()
  const now = new Date()
  db.insert(persons)
    .values({
      id,
      displayName,
      role,
      pronounsHint: input.pronounsHint ?? null,
      notes: input.notes ?? null,
      status: 'ACTIVE',
      deletionGeneration: 0,
      mergedIntoPersonId: null,
      createdAt: now,
      updatedAt: now
    })
    .run()
  const row = db.select().from(persons).where(eq(persons.id, id)).get()
  if (!row) throw new Error('Failed to create person')
  return mapPerson(row)
}

export async function getPerson(id: string): Promise<Person | null> {
  const db = getDb()
  const row = db.select().from(persons).where(eq(persons.id, id)).get()
  return row ? mapPerson(row) : null
}

export async function listPersons(options?: {
  includeTombstoned?: boolean
  includeDeleted?: boolean
}): Promise<Person[]> {
  const db = getDb()
  const rows = db.select().from(persons).orderBy(asc(persons.displayName)).all()
  return rows
    .filter((row) => {
      if (!options?.includeTombstoned && row.status === 'TOMBSTONED') return false
      if (!options?.includeDeleted && row.status === 'DELETED') return false
      return true
    })
    .map(mapPerson)
}

/**
 * Rename or update biographical fields. `updatedAt` is bumped; no deletion
 * generation change — a rename does not invalidate biometric derivatives.
 */
export async function updatePerson(
  id: string,
  input: UpdatePersonInput,
  expected?: DirectoryPerson
): Promise<Person> {
  assertNoForbiddenIdentityField(input as unknown as Record<string, unknown>)
  const db = getDb()
  const existing = db.select().from(persons).where(eq(persons.id, id)).get()
  if (!existing) throw new Error(`Person not found: ${id}`)
  if (existing.status !== 'ACTIVE') {
    throw new Error(`Cannot update person ${id} — status is ${existing.status}`)
  }
  if (expected) checkDirectoryPerson(existing, expected)
  const patch: Partial<typeof persons.$inferInsert> = { updatedAt: new Date() }
  if (input.displayName !== undefined) {
    patch.displayName = normalizeDisplayName(input.displayName)
  }
  if (input.role !== undefined) {
    patch.role = personRoleSchema.parse(input.role)
  }
  if (input.pronounsHint !== undefined) patch.pronounsHint = input.pronounsHint
  if (input.notes !== undefined) patch.notes = input.notes
  db.update(persons).set(patch).where(eq(persons.id, id)).run()
  const updated = db.select().from(persons).where(eq(persons.id, id)).get()
  if (!updated) throw new Error('Person vanished after update')
  return mapPerson(updated)
}

function revokeDirectoryConsents(tx: IdentityTx, id: string, now: Date): void {
  // Revoke every active consent and bump CONSENT-scoped generations so
  // VRS-280 biometric stores invalidate for this person.
  const activeConsents = tx
    .select()
    .from(voiceEnrollmentConsents)
    .where(
      and(eq(voiceEnrollmentConsents.personId, id), eq(voiceEnrollmentConsents.status, 'GRANTED'))
    )
    .all()
  for (const consent of activeConsents) {
    const consentGeneration = bumpDeletionGeneration(
      tx,
      { scope: 'CONSENT', scopeId: consent.id, reason: 'consent_revoked' },
      now
    )
    tx.update(voiceEnrollmentConsents)
      .set({
        status: 'REVOKED',
        revokedAt: now,
        deletionGenerationOnRevoke: consentGeneration
      })
      .where(eq(voiceEnrollmentConsents.id, consent.id))
      .run()
  }
}

function checkDirectoryPerson(row: typeof persons.$inferSelect, expected: DirectoryPerson): void {
  if (
    row.id !== expected.id ||
    row.status !== 'ACTIVE' ||
    row.displayName !== expected.displayName ||
    row.role !== expected.role ||
    row.updatedAt.getTime() !== expected.updatedAt.getTime() ||
    row.deletionGeneration !== expected.deletionGeneration
  )
    throw new Error('The directory changed. Reload people and try again.')
}

export async function changeDirectoryPerson(input: DirectoryChange): Promise<Person> {
  const request = directoryChangeSchema.parse(input)
  if (request.kind === 'rename')
    return updatePerson(request.source.id, { displayName: request.name }, request.source)
  assertParticipantDisplayLabel(request.keep.displayName)
  return mergePerson(request.source.id, request.keep.id, request)
}

/**
 * Merge `sourceId` into `targetId`. Source becomes TOMBSTONED with
 * `mergedIntoPersonId = targetId`. All `service_participants.personId` that
 * pointed at source are rewritten to target. Assignment history is
 * untouched — assignments continue to point at the same participants.
 * A generation is bumped for the source scope so future biometric stores
 * can invalidate.
 */
export async function mergePerson(
  sourceId: string,
  targetId: string,
  expected?: Extract<DirectoryChange, { kind: 'merge' }>
): Promise<Person> {
  if (sourceId === targetId) {
    throw new Error('Cannot merge a person into itself')
  }
  const db = getDb()
  const now = new Date()
  db.transaction((tx) => {
    const source = tx.select().from(persons).where(eq(persons.id, sourceId)).get()
    const target = tx.select().from(persons).where(eq(persons.id, targetId)).get()
    if (!source) throw new Error(`Source person not found: ${sourceId}`)
    if (!target) throw new Error(`Target person not found: ${targetId}`)
    if (target.status !== 'ACTIVE') {
      throw new Error(`Cannot merge into non-ACTIVE person (${target.status})`)
    }
    if (source.status !== 'ACTIVE') {
      throw new Error(`Cannot merge from non-ACTIVE person (${source.status})`)
    }

    if (expected) {
      checkDirectoryPerson(source, expected.source)
      checkDirectoryPerson(target, expected.keep)
    }
    revokeDirectoryConsents(tx, sourceId, now)
    // Keep service labels and assignments. A directory edit never attributes
    // prior audio to the surviving person, even on legacy recordings.
    tx.update(serviceParticipants)
      .set({ personId: targetId, reviewOnly: true, updatedAt: now })
      .where(eq(serviceParticipants.personId, sourceId))
      .run()

    // Retain original provenance without offering obsolete recognition results.
    tx.update(speakerSuggestions)
      .set({ status: 'STALE', resolvedAt: now })
      .where(
        and(
          eq(speakerSuggestions.suggestedPersonId, sourceId),
          eq(speakerSuggestions.status, 'PENDING')
        )
      )
      .run()

    const generation = bumpDeletionGeneration(
      tx,
      { scope: 'PERSON', scopeId: sourceId, reason: 'person_merged' },
      now
    )

    tx.update(persons)
      .set({
        status: 'TOMBSTONED',
        mergedIntoPersonId: targetId,
        deletionGeneration: generation,
        updatedAt: now
      })
      .where(eq(persons.id, sourceId))
      .run()
  })

  const updated = db.select().from(persons).where(eq(persons.id, sourceId)).get()
  if (!updated) throw new Error('Merged person vanished')
  return mapPerson(updated)
}

/**
 * Split `sourcePersonId` into a new `Person` created from `newPersonInput`,
 * migrating the caller-selected participant ids to the new person. Only
 * participants explicitly listed are moved; the rest stay linked to the
 * source. Assignment supersession history is untouched.
 */
export async function splitPerson(input: {
  sourcePersonId: string
  newPersonInput: CreatePersonInput
  participantIdsToMove: readonly string[]
}): Promise<{ source: Person; created: Person }> {
  const db = getDb()
  const now = new Date()
  assertNoForbiddenIdentityField(input.newPersonInput as unknown as Record<string, unknown>)
  const displayName = normalizeDisplayName(input.newPersonInput.displayName)
  const role = personRoleSchema.parse(input.newPersonInput.role ?? 'unspecified')
  const createdId = randomUUID()
  db.transaction((tx) => {
    const source = tx.select().from(persons).where(eq(persons.id, input.sourcePersonId)).get()
    if (!source) throw new Error(`Source person not found: ${input.sourcePersonId}`)
    if (source.status !== 'ACTIVE') {
      throw new Error(`Cannot split a non-ACTIVE person (${source.status})`)
    }

    tx.insert(persons)
      .values({
        id: createdId,
        displayName,
        role,
        pronounsHint: input.newPersonInput.pronounsHint ?? null,
        notes: input.newPersonInput.notes ?? null,
        status: 'ACTIVE',
        deletionGeneration: 0,
        mergedIntoPersonId: null,
        createdAt: now,
        updatedAt: now
      })
      .run()

    if (input.participantIdsToMove.length > 0) {
      // Only migrate participants that (a) are named and (b) currently point
      // at the source. Silently ignore ids that already belong elsewhere so
      // repeat calls are idempotent.
      tx.update(serviceParticipants)
        .set({ personId: createdId, updatedAt: now })
        .where(
          and(
            eq(serviceParticipants.personId, input.sourcePersonId),
            inArray(serviceParticipants.id, [...input.participantIdsToMove])
          )
        )
        .run()
    }

    const generation = bumpDeletionGeneration(
      tx,
      { scope: 'PERSON', scopeId: input.sourcePersonId, reason: 'person_split' },
      now
    )

    tx.update(persons)
      .set({ deletionGeneration: generation, updatedAt: now })
      .where(eq(persons.id, input.sourcePersonId))
      .run()
  })

  const source = db.select().from(persons).where(eq(persons.id, input.sourcePersonId)).get()
  const created = db.select().from(persons).where(eq(persons.id, createdId)).get()
  if (!source || !created) throw new Error('Split failed to persist')
  return { source: mapPerson(source), created: mapPerson(created) }
}

/**
 * Soft-delete: mark TOMBSTONED and bump generation. Participants keep their
 * link so historical citations resolve; suggestions/assignments untouched.
 */
export async function tombstonePerson(
  id: string,
  reason: IdentityDeletionReason = 'person_tombstoned'
): Promise<Person> {
  const db = getDb()
  const now = new Date()
  db.transaction((tx) => {
    const existing = tx.select().from(persons).where(eq(persons.id, id)).get()
    if (!existing) throw new Error(`Person not found: ${id}`)
    if (existing.status === 'DELETED') {
      throw new Error(`Cannot tombstone a DELETED person`)
    }
    const generation = bumpDeletionGeneration(tx, { scope: 'PERSON', scopeId: id, reason }, now)
    tx.update(persons)
      .set({ status: 'TOMBSTONED', deletionGeneration: generation, updatedAt: now })
      .where(eq(persons.id, id))
      .run()
  })
  const updated = db.select().from(persons).where(eq(persons.id, id)).get()
  if (!updated) throw new Error('Tombstoned person vanished')
  return mapPerson(updated)
}

/**
 * Hard-delete: participants are flipped back to `ANONYMOUS` (personId set
 * null), display name is scrubbed to `deleted_person_<id>`, active consents
 * are revoked with CONSENT-scoped deletion generations, suggestions that
 * targeted the person are deleted, and a PERSON generation bump records the
 * purge. Historical assignments continue to resolve — the participant is
 * still there, now anonymous; no assignment row is destroyed.
 *
 * This is a soft status update (status=DELETED), not a physical DELETE, so
 * FK ON DELETE CASCADE does not apply — consents must be revoked explicitly.
 */
export async function hardDeletePerson(id: string): Promise<Person> {
  const db = getDb()
  const now = new Date()
  db.transaction((tx) => {
    const existing = tx.select().from(persons).where(eq(persons.id, id)).get()
    if (!existing) throw new Error(`Person not found: ${id}`)

    // Flip participants to ANONYMOUS in-place (FK SET NULL handles personId).
    tx.update(serviceParticipants)
      .set({ kind: 'ANONYMOUS', personId: null, updatedAt: now })
      .where(eq(serviceParticipants.personId, id))
      .run()

    revokeDirectoryConsents(tx, id, now)

    // Drop suggestions targeting this person (soft-delete person leaves FK
    // rows otherwise dangling as PENDING identity proposals).
    tx.delete(speakerSuggestions).where(eq(speakerSuggestions.suggestedPersonId, id)).run()

    const generation = bumpDeletionGeneration(
      tx,
      { scope: 'PERSON', scopeId: id, reason: 'person_deleted' },
      now
    )

    tx.update(persons)
      .set({
        status: 'DELETED',
        displayName: `deleted_person_${id}`,
        pronounsHint: null,
        notes: null,
        deletionGeneration: generation,
        updatedAt: now
      })
      .where(eq(persons.id, id))
      .run()
  })

  const updated = db.select().from(persons).where(eq(persons.id, id)).get()
  if (!updated) throw new Error('Hard-deleted person vanished')
  return mapPerson(updated)
}

// ---------- Service participant ----------

export interface UpsertParticipantInput {
  serviceRunId: string
  kind: ParticipantKind
  personId?: string | null
  displayLabel: string
}

/** Create an anonymous or person-linked participant for a service run. */
export async function createServiceParticipant(
  input: UpsertParticipantInput
): Promise<ServiceParticipant> {
  return createServiceParticipantSync(getDb(), input)
}

function createServiceParticipantSync(
  db: IdentityDb,
  input: UpsertParticipantInput,
  reviewOnly = false
): ServiceParticipant {
  assertNoForbiddenIdentityField(input as unknown as Record<string, unknown>)
  assertParticipantDisplayLabel(input.displayLabel)
  if (input.kind === 'PERSON_LINKED' && !input.personId) {
    throw new Error('PERSON_LINKED participant must have a personId')
  }
  if (input.kind === 'ANONYMOUS' && input.personId) {
    throw new Error('ANONYMOUS participant must not have a personId')
  }
  const now = new Date()
  const id = randomUUID()
  db.insert(serviceParticipants)
    .values({
      id,
      serviceRunId: input.serviceRunId,
      kind: input.kind,
      reviewOnly,
      personId: input.personId ?? null,
      displayLabel: input.displayLabel,
      createdAt: now,
      updatedAt: now
    })
    .run()
  const row = db.select().from(serviceParticipants).where(eq(serviceParticipants.id, id)).get()
  if (!row) throw new Error('Failed to create participant')
  return mapParticipant(row)
}

export async function listParticipantsForRun(serviceRunId: string): Promise<ServiceParticipant[]> {
  const db = getDb()
  return db
    .select()
    .from(serviceParticipants)
    .where(eq(serviceParticipants.serviceRunId, serviceRunId))
    .orderBy(asc(serviceParticipants.displayLabel))
    .all()
    .map(mapParticipant)
}

export async function getServiceParticipant(id: string): Promise<ServiceParticipant | null> {
  const db = getDb()
  const row = db.select().from(serviceParticipants).where(eq(serviceParticipants.id, id)).get()
  return row ? mapParticipant(row) : null
}

/** Link an existing anonymous participant to a person or unlink it. */
export async function linkParticipantToPerson(
  participantId: string,
  personId: string | null
): Promise<ServiceParticipant> {
  return getDb().transaction((tx) => linkParticipantToPersonSync(tx, participantId, personId))
}

function linkParticipantToPersonSync(
  tx: IdentityTx,
  participantId: string,
  personId: string | null
): ServiceParticipant {
  const now = new Date()
  const existing = tx
    .select()
    .from(serviceParticipants)
    .where(eq(serviceParticipants.id, participantId))
    .get()
  if (!existing) throw new Error(`Participant not found: ${participantId}`)
  if (personId !== null) {
    const person = tx.select().from(persons).where(eq(persons.id, personId)).get()
    if (!person) throw new Error(`Person not found: ${personId}`)
    if (person.status === 'DELETED') {
      throw new Error(`Cannot link participant to DELETED person`)
    }
  }
  tx.update(serviceParticipants)
    .set({
      personId,
      kind: personId === null ? 'ANONYMOUS' : 'PERSON_LINKED',
      updatedAt: now
    })
    .where(eq(serviceParticipants.id, participantId))
    .run()
  const row = tx
    .select()
    .from(serviceParticipants)
    .where(eq(serviceParticipants.id, participantId))
    .get()
  if (!row) throw new Error('Participant vanished after link')
  return mapParticipant(row)
}

// ---------- Speaker assignment (append-only) ----------

export interface AppendAssignmentInput {
  serviceRunId: string
  diarizationRunId: string
  serviceParticipantId: string
  scope: AssignmentScope
  speakerClusterId?: string | null
  speakerTurnId?: string | null
  /** Public append is reviewer-only; suggestion accepts use {@link acceptSuggestion}. */
  source?: 'reviewer'
  acceptedFromSuggestionId?: string | null
  reviewerNoteExcerpt?: string | null
}

/**
 * Append a fresh reviewer assignment. Corrections use
 * {@link correctAssignment}. `suggestion_accepted` assignments are created
 * only inside {@link acceptSuggestion} — this boundary rejects that source
 * so model output cannot become identity without the accept transaction.
 */
export async function appendAssignment(input: AppendAssignmentInput): Promise<SpeakerAssignment> {
  return appendAssignmentSync(getDb(), input)
}

function appendAssignmentSync(db: IdentityDb, input: AppendAssignmentInput): SpeakerAssignment {
  assertNoForbiddenIdentityField(input as unknown as Record<string, unknown>)
  validateAssignmentScope(input.scope, input.speakerClusterId, input.speakerTurnId)
  // Narrowed type is reviewer-only; still reject forged payloads at runtime.
  const forgedSource = (input as { source?: string }).source
  if (forgedSource === 'suggestion_accepted') {
    throw new Error(
      'suggestion_accepted assignments must be created via acceptSuggestion — appendAssignment is reviewer-only'
    )
  }
  if (input.acceptedFromSuggestionId) {
    throw new Error('reviewer-source assignments must not carry acceptedFromSuggestionId')
  }

  const participant = db
    .select()
    .from(serviceParticipants)
    .where(eq(serviceParticipants.id, input.serviceParticipantId))
    .get()
  if (!participant) {
    throw new Error(`Service participant not found: ${input.serviceParticipantId}`)
  }
  if (participant.serviceRunId !== input.serviceRunId) {
    throw new Error('Participant does not belong to the assignment service run')
  }

  const diarizationRun = db
    .select()
    .from(diarizationRuns)
    .where(eq(diarizationRuns.id, input.diarizationRunId))
    .get()
  if (!diarizationRun) {
    throw new Error(`Diarization run not found: ${input.diarizationRunId}`)
  }
  if (diarizationRun.serviceRunId !== input.serviceRunId) {
    throw new Error('Diarization run does not belong to the assignment service run')
  }

  const now = new Date()
  const id = randomUUID()
  db.insert(speakerAssignments)
    .values({
      id,
      serviceRunId: input.serviceRunId,
      diarizationRunId: input.diarizationRunId,
      serviceParticipantId: input.serviceParticipantId,
      scope: input.scope,
      speakerClusterId: input.speakerClusterId ?? null,
      speakerTurnId: input.speakerTurnId ?? null,
      source: 'reviewer',
      acceptedFromSuggestionId: null,
      supersedesAssignmentId: null,
      reviewerNoteExcerpt: input.reviewerNoteExcerpt ?? null,
      createdAt: now
    })
    .run()
  const row = db.select().from(speakerAssignments).where(eq(speakerAssignments.id, id)).get()
  if (!row) throw new Error('Failed to append assignment')
  return mapAssignment(row)
}

interface CorrectAssignmentInput {
  supersedesAssignmentId: string
  serviceParticipantId?: string
  reviewerNoteExcerpt?: string | null
}

/**
 * Append a correction that supersedes an existing assignment. The prior row
 * is never mutated — a new row is inserted with `supersedesAssignmentId`
 * pointing at it.
 */
export async function correctAssignment(input: CorrectAssignmentInput): Promise<SpeakerAssignment> {
  return correctAssignmentSync(getDb(), input)
}

function correctAssignmentSync(db: IdentityDb, input: CorrectAssignmentInput): SpeakerAssignment {
  const now = new Date()
  const prior = db
    .select()
    .from(speakerAssignments)
    .where(eq(speakerAssignments.id, input.supersedesAssignmentId))
    .get()
  if (!prior) throw new Error(`Prior assignment not found: ${input.supersedesAssignmentId}`)

  const nextParticipantId = input.serviceParticipantId ?? prior.serviceParticipantId
  if (input.serviceParticipantId && input.serviceParticipantId !== prior.serviceParticipantId) {
    const participant = db
      .select()
      .from(serviceParticipants)
      .where(eq(serviceParticipants.id, input.serviceParticipantId))
      .get()
    if (!participant) {
      throw new Error(`Service participant not found: ${input.serviceParticipantId}`)
    }
    if (participant.serviceRunId !== prior.serviceRunId) {
      throw new Error('Participant does not belong to the assignment service run')
    }
  }

  const id = randomUUID()
  db.insert(speakerAssignments)
    .values({
      id,
      serviceRunId: prior.serviceRunId,
      diarizationRunId: prior.diarizationRunId,
      serviceParticipantId: nextParticipantId,
      scope: prior.scope,
      speakerClusterId: prior.speakerClusterId,
      speakerTurnId: prior.speakerTurnId,
      source: 'reviewer',
      acceptedFromSuggestionId: null,
      supersedesAssignmentId: input.supersedesAssignmentId,
      reviewerNoteExcerpt: input.reviewerNoteExcerpt ?? null,
      createdAt: now
    })
    .run()
  const row = db.select().from(speakerAssignments).where(eq(speakerAssignments.id, id)).get()
  if (!row) throw new Error('Failed to correct assignment')
  return mapAssignment(row)
}

export async function listAssignmentsForRun(serviceRunId: string): Promise<SpeakerAssignment[]> {
  return listAssignmentsForRunSync(getDb(), serviceRunId)
}

function listAssignmentsForRunSync(db: IdentityDb, serviceRunId: string): SpeakerAssignment[] {
  return db
    .select()
    .from(speakerAssignments)
    .where(eq(speakerAssignments.serviceRunId, serviceRunId))
    .orderBy(asc(speakerAssignments.createdAt))
    .all()
    .map(mapAssignment)
}

function currentClusterReview(
  tx: IdentityTx,
  input: ReviewClusterIdentityInput
): {
  current: SpeakerAssignment | null
  participant: typeof serviceParticipants.$inferSelect | null
} {
  const { serviceRunId, diarizationRunId, clusterId } = input
  const { run } = requireSpeakerReviewContext(tx, serviceRunId, diarizationRunId)
  const solo = tx
    .select({ label: speakerClusters.label })
    .from(speakerClusters)
    .innerJoin(speakerTurns, eq(speakerTurns.speakerClusterId, speakerClusters.id))
    .where(
      and(
        eq(speakerClusters.id, clusterId),
        eq(speakerClusters.diarizationRunId, diarizationRunId),
        eq(speakerClusters.anonymous, true),
        eq(speakerTurns.serviceRunId, serviceRunId),
        eq(speakerTurns.diarizationRunId, diarizationRunId),
        eq(speakerTurns.recordingId, run.recordingId),
        eq(speakerTurns.stale, false),
        eq(speakerTurns.overlap, false)
      )
    )
    .get()
  if (!solo || solo.label === 'unknown' || solo.label === 'cluster_worship_song') {
    throw new Error('Select an individual speaker in this analysis.')
  }

  const current = resolveClusterAssignment(listAssignmentsForRunSync(tx, serviceRunId), clusterId)
  if (
    (current?.id ?? null) !== input.expectedAssignmentId ||
    (current && current.diarizationRunId !== diarizationRunId)
  ) {
    throw new Error('The speaker assignment changed. Refresh the service and try again.')
  }
  const participant = current
    ? tx
        .select()
        .from(serviceParticipants)
        .where(
          and(
            eq(serviceParticipants.id, current.serviceParticipantId),
            eq(serviceParticipants.serviceRunId, serviceRunId)
          )
        )
        .get()
    : null
  if ((current && !participant) || (participant?.personId ?? null) !== input.expectedPersonId) {
    throw new Error('The linked person changed. Refresh the service and try again.')
  }
  return { current, participant: participant ?? null }
}

function activePerson(tx: IdentityTx, id: string): Person {
  const person = tx.select().from(persons).where(eq(persons.id, id)).get()
  if (person?.status !== 'ACTIVE')
    throw new Error('This person is no longer available. Choose an active person.')
  return mapPerson(person)
}

/** A participant may also identify other speakers or individual turns. Keep their history intact. */
export async function reviewClusterIdentity(
  input: ReviewClusterIdentityInput
): Promise<SpeakerAssignment> {
  assertNoForbiddenIdentityField(input)
  assertNoForbiddenIdentityField(input.change)
  const { serviceRunId, diarizationRunId, clusterId, change } = input
  return getDb().transaction(
    (tx) => {
      const { current, participant } = currentClusterReview(tx, input)
      let person: Person | null = null
      let displayLabel: string
      switch (change.kind) {
        case 'name':
          displayLabel = change.displayLabel.trim()
          if (participant?.personId) person = activePerson(tx, participant.personId)
          break
        case 'unlink':
          if (!participant?.personId) throw new Error('This speaker has no linked person.')
          displayLabel = participant.displayLabel
          break
        case 'link':
          person = activePerson(tx, change.personId)
          displayLabel = person.displayName
          break
        case 'create':
          person = createPersonSync(tx, { displayName: change.displayName })
          displayLabel = person.displayName
          break
        default:
          throw new Error('Invalid speaker review action.')
      }

      if (
        current &&
        participant?.displayLabel === displayLabel &&
        participant.personId === (person?.id ?? null)
      ) {
        return current
      }
      const next = createServiceParticipantSync(
        tx,
        {
          serviceRunId,
          kind: 'ANONYMOUS',
          displayLabel
        },
        // Preserve the existing classification only for a service-label edit.
        // Linking a directory entry never opts that person into recognition.
        change.kind === 'name' && participant?.personId ? participant.reviewOnly : true
      )
      if (person) linkParticipantToPersonSync(tx, next.id, person.id)
      return current
        ? correctAssignmentSync(tx, {
            supersedesAssignmentId: current.id,
            serviceParticipantId: next.id
          })
        : appendAssignmentSync(tx, {
            serviceRunId,
            diarizationRunId,
            serviceParticipantId: next.id,
            scope: 'CLUSTER',
            speakerClusterId: clusterId
          })
    },
    { behavior: 'immediate' }
  )
}

function validateAssignmentScope(
  scope: AssignmentScope,
  clusterId: string | null | undefined,
  turnId: string | null | undefined
): void {
  if (scope === 'CLUSTER') {
    if (!clusterId) throw new Error('CLUSTER assignment must have a non-null speakerClusterId')
    if (turnId) throw new Error('CLUSTER assignment must have a null speakerTurnId')
  }
  if (scope === 'TURN') {
    if (!turnId) throw new Error('TURN assignment must have a non-null speakerTurnId')
  }
}

// ---------- Speaker suggestion ----------

export interface CreateSuggestionInput {
  serviceRunId: string
  diarizationRunId: string
  speakerClusterId: string
  suggestedPersonId: string
  origin: SuggestionOrigin
  confidence?: number | null
  profileVersion?: string | null
}

export async function createSuggestion(input: CreateSuggestionInput): Promise<SpeakerSuggestion> {
  assertNoForbiddenIdentityField(input as unknown as Record<string, unknown>)
  const db = getDb()
  const now = new Date()
  const id = randomUUID()
  if (input.origin === 'manual_hint') {
    if (input.confidence != null || input.profileVersion != null) {
      throw new Error('manual_hint suggestions must have null confidence + profileVersion')
    }
  }
  if (input.origin === 'recognition_pending' && !input.profileVersion) {
    throw new Error('recognition_pending suggestions must record a profileVersion')
  }
  db.insert(speakerSuggestions)
    .values({
      id,
      serviceRunId: input.serviceRunId,
      diarizationRunId: input.diarizationRunId,
      speakerClusterId: input.speakerClusterId,
      suggestedPersonId: input.suggestedPersonId,
      origin: input.origin,
      confidence: input.confidence ?? null,
      profileVersion: input.profileVersion ?? null,
      status: 'PENDING',
      acceptedAssignmentId: null,
      rejectedReason: null,
      createdAt: now,
      resolvedAt: null
    })
    .run()
  const row = db.select().from(speakerSuggestions).where(eq(speakerSuggestions.id, id)).get()
  if (!row) throw new Error('Failed to create suggestion')
  return mapSuggestion(row)
}

export async function listSuggestionsForRun(
  serviceRunId: string,
  options?: { status?: SuggestionStatus }
): Promise<SpeakerSuggestion[]> {
  const db = getDb()
  const rows = db
    .select()
    .from(speakerSuggestions)
    .where(eq(speakerSuggestions.serviceRunId, serviceRunId))
    .orderBy(asc(speakerSuggestions.createdAt))
    .all()
  return rows
    .filter((row) => (options?.status ? row.status === options.status : true))
    .map(mapSuggestion)
}

/**
 * Transactionally accept a PENDING suggestion:
 *   1. Insert the corresponding `SpeakerAssignment`
 *      (`source = 'suggestion_accepted'`, `acceptedFromSuggestionId = id`).
 *   2. Update the suggestion row to `ACCEPTED` and record
 *      `acceptedAssignmentId`.
 * Both mutations happen in the same `db.transaction` so a caller never
 * observes a partially-accepted suggestion.
 */
export async function acceptSuggestion(input: {
  suggestionId: string
  serviceParticipantId: string
  reviewerNoteExcerpt?: string | null
}): Promise<{ suggestion: SpeakerSuggestion; assignment: SpeakerAssignment }> {
  const db = getDb()
  const now = new Date()
  const assignmentId = randomUUID()
  db.transaction((tx) => {
    const suggestion = tx
      .select()
      .from(speakerSuggestions)
      .where(eq(speakerSuggestions.id, input.suggestionId))
      .get()
    if (!suggestion) throw new Error(`Suggestion not found: ${input.suggestionId}`)
    if (suggestion.status !== 'PENDING') {
      throw new Error(
        `Cannot accept suggestion ${input.suggestionId} — status is ${suggestion.status} (only PENDING may be accepted)`
      )
    }
    const participant = tx
      .select()
      .from(serviceParticipants)
      .where(eq(serviceParticipants.id, input.serviceParticipantId))
      .get()
    if (!participant) {
      throw new Error(`Participant not found: ${input.serviceParticipantId}`)
    }
    if (participant.serviceRunId !== suggestion.serviceRunId) {
      throw new Error('Participant does not belong to the suggestion service run')
    }

    tx.insert(speakerAssignments)
      .values({
        id: assignmentId,
        serviceRunId: suggestion.serviceRunId,
        diarizationRunId: suggestion.diarizationRunId,
        serviceParticipantId: input.serviceParticipantId,
        scope: 'CLUSTER',
        speakerClusterId: suggestion.speakerClusterId,
        speakerTurnId: null,
        source: 'suggestion_accepted',
        acceptedFromSuggestionId: input.suggestionId,
        supersedesAssignmentId: null,
        reviewerNoteExcerpt: input.reviewerNoteExcerpt ?? null,
        createdAt: now
      })
      .run()

    tx.update(speakerSuggestions)
      .set({
        status: 'ACCEPTED',
        acceptedAssignmentId: assignmentId,
        resolvedAt: now
      })
      .where(eq(speakerSuggestions.id, input.suggestionId))
      .run()
  })

  const suggestion = db
    .select()
    .from(speakerSuggestions)
    .where(eq(speakerSuggestions.id, input.suggestionId))
    .get()
  const assignment = db
    .select()
    .from(speakerAssignments)
    .where(eq(speakerAssignments.id, assignmentId))
    .get()
  if (!suggestion || !assignment) throw new Error('Accept transaction failed to persist')
  return { suggestion: mapSuggestion(suggestion), assignment: mapAssignment(assignment) }
}

export async function rejectSuggestion(
  suggestionId: string,
  reason: SuggestionRejectReason
): Promise<SpeakerSuggestion> {
  const db = getDb()
  const now = new Date()
  const existing = db
    .select()
    .from(speakerSuggestions)
    .where(eq(speakerSuggestions.id, suggestionId))
    .get()
  if (!existing) throw new Error(`Suggestion not found: ${suggestionId}`)
  if (existing.status !== 'PENDING') {
    throw new Error(
      `Cannot reject suggestion ${suggestionId} — status is ${existing.status} (only PENDING may be rejected)`
    )
  }
  db.update(speakerSuggestions)
    .set({ status: 'REJECTED', rejectedReason: reason, resolvedAt: now })
    .where(eq(speakerSuggestions.id, suggestionId))
    .run()
  const row = db
    .select()
    .from(speakerSuggestions)
    .where(eq(speakerSuggestions.id, suggestionId))
    .get()
  if (!row) throw new Error('Rejected suggestion vanished')
  return mapSuggestion(row)
}

/**
 * Bulk-mark all PENDING suggestions attached to a diarization run as STALE.
 * Called from the diarization SUPERSEDED path so callers of `listSuggestions*`
 * can never accept a suggestion whose evidence is out-of-date.
 *
 * Idempotent — a repeat call after the first pass returns 0.
 */
export async function markSuggestionsStaleForDiarizationRun(
  diarizationRunId: string
): Promise<number> {
  const db = getDb()
  const now = new Date()
  const result = db
    .update(speakerSuggestions)
    .set({ status: 'STALE', resolvedAt: now })
    .where(
      and(
        eq(speakerSuggestions.diarizationRunId, diarizationRunId),
        eq(speakerSuggestions.status, 'PENDING')
      )
    )
    .run()
  return result.changes
}

/**
 * Compatibility helper — mark any PENDING suggestion attached to a
 * diarization run whose version_status has become SUPERSEDED. Cheaper to
 * call from a diarization complete hook than joining across tables.
 */
export async function markSuggestionsStaleForSupersededDiarization(
  serviceRunId: string
): Promise<number> {
  const db = getDb()
  const now = new Date()
  const supersededRuns = db
    .select({ id: diarizationRuns.id })
    .from(diarizationRuns)
    .where(
      and(
        eq(diarizationRuns.serviceRunId, serviceRunId),
        eq(diarizationRuns.versionStatus, 'SUPERSEDED')
      )
    )
    .all()
    .map((row) => row.id)
  if (supersededRuns.length === 0) return 0
  const result = db
    .update(speakerSuggestions)
    .set({ status: 'STALE', resolvedAt: now })
    .where(
      and(
        inArray(speakerSuggestions.diarizationRunId, supersededRuns),
        eq(speakerSuggestions.status, 'PENDING')
      )
    )
    .run()
  return result.changes
}

// ---------- Voice enrollment consent ----------

export interface GrantConsentInput {
  personId: string
  purpose: EnrollmentPurpose
  profileVersion: string
  expiresAt?: Date | null
}

export async function grantVoiceEnrollmentConsent(
  input: GrantConsentInput
): Promise<VoiceEnrollmentConsent> {
  assertNoForbiddenIdentityField(input as unknown as Record<string, unknown>)
  const db = getDb()
  const now = new Date()
  const id = randomUUID()
  const person = db.select().from(persons).where(eq(persons.id, input.personId)).get()
  if (!person) throw new Error(`Person not found: ${input.personId}`)
  if (person.status === 'DELETED') {
    throw new Error('Cannot grant consent for DELETED person')
  }
  db.insert(voiceEnrollmentConsents)
    .values({
      id,
      personId: input.personId,
      purpose: input.purpose,
      status: 'GRANTED',
      profileVersion: input.profileVersion,
      grantedAt: now,
      revokedAt: null,
      expiresAt: input.expiresAt ?? null,
      deletionGenerationOnRevoke: null,
      createdAt: now
    })
    .run()
  const row = db
    .select()
    .from(voiceEnrollmentConsents)
    .where(eq(voiceEnrollmentConsents.id, id))
    .get()
  if (!row) throw new Error('Failed to grant consent')
  return mapConsent(row)
}

/**
 * Revoke an active consent. Bumps a `CONSENT`-scoped deletion generation so
 * downstream biometric derivative stores (VRS-280+) know to purge.
 */
export async function revokeVoiceEnrollmentConsent(
  consentId: string
): Promise<VoiceEnrollmentConsent> {
  const db = getDb()
  const now = new Date()
  db.transaction((tx) => {
    const existing = tx
      .select()
      .from(voiceEnrollmentConsents)
      .where(eq(voiceEnrollmentConsents.id, consentId))
      .get()
    if (!existing) throw new Error(`Consent not found: ${consentId}`)
    if (existing.status !== 'GRANTED') {
      throw new Error(`Cannot revoke consent ${consentId} — status is ${existing.status}`)
    }
    const generation = bumpDeletionGeneration(
      tx,
      { scope: 'CONSENT', scopeId: consentId, reason: 'consent_revoked' },
      now
    )
    tx.update(voiceEnrollmentConsents)
      .set({
        status: 'REVOKED',
        revokedAt: now,
        deletionGenerationOnRevoke: generation
      })
      .where(eq(voiceEnrollmentConsents.id, consentId))
      .run()
  })
  const row = db
    .select()
    .from(voiceEnrollmentConsents)
    .where(eq(voiceEnrollmentConsents.id, consentId))
    .get()
  if (!row) throw new Error('Revoked consent vanished')
  return mapConsent(row)
}

export async function listConsentsForPerson(personId: string): Promise<VoiceEnrollmentConsent[]> {
  const db = getDb()
  return db
    .select()
    .from(voiceEnrollmentConsents)
    .where(eq(voiceEnrollmentConsents.personId, personId))
    .orderBy(desc(voiceEnrollmentConsents.grantedAt))
    .all()
    .map(mapConsent)
}

// ---------- Deletion generation reads ----------

export async function listDeletionGenerations(options?: {
  scope?: DeletionScope
  scopeId?: string
}): Promise<IdentityDeletionGeneration[]> {
  const db = getDb()
  const rows = db
    .select()
    .from(identityDeletionGenerations)
    .orderBy(desc(identityDeletionGenerations.createdAt))
    .all()
  return rows
    .filter((row) => {
      if (options?.scope && row.scope !== options.scope) return false
      if (options?.scopeId && row.scopeId !== options.scopeId) return false
      return true
    })
    .map(mapDeletionGeneration)
}

/** Latest generation for a scope, or 0 if none recorded. */
export async function currentDeletionGeneration(
  scope: DeletionScope,
  scopeId: string
): Promise<number> {
  const db = getDb()
  const row = db
    .select({ generation: identityDeletionGenerations.generation })
    .from(identityDeletionGenerations)
    .where(
      and(
        eq(identityDeletionGenerations.scope, scope),
        eq(identityDeletionGenerations.scopeId, scopeId)
      )
    )
    .orderBy(desc(identityDeletionGenerations.generation))
    .get()
  return row?.generation ?? 0
}

// ---------- Purge (called from serviceUnderstandingPurge) ----------

/**
 * Cascade-safe purge of every identity artifact scoped to a service run.
 * Called from {@link purgeServiceUnderstandingForRun} after
 * `purgeDiarizationForRun`. Records a `PARTICIPANT`-scoped deletion
 * generation for each participant that survived so downstream derivative
 * stores (VRS-280+) can invalidate on next read even after the participant
 * row has been removed by cascade.
 *
 * `Person` rows and `VoiceEnrollmentConsent` rows are **not** deleted —
 * they belong to the local person directory and outlive individual service
 * runs (matching the design brief cascade table).
 */
export async function purgeSpeakerIdentityForRun(serviceRunId: string): Promise<{
  participantsDeleted: number
  assignmentsDeleted: number
  suggestionsDeleted: number
  generationsRecorded: number
}> {
  const db = getDb()
  const now = new Date()
  const result = db.transaction((tx) => {
    // Collect participants first so we can record a deletion generation per id.
    const participantIds = tx
      .select({ id: serviceParticipants.id })
      .from(serviceParticipants)
      .where(eq(serviceParticipants.serviceRunId, serviceRunId))
      .all()
      .map((row) => row.id)

    let generationsRecorded = 0
    for (const scopeId of participantIds) {
      bumpDeletionGeneration(
        tx,
        {
          scope: 'PARTICIPANT',
          scopeId,
          reason: 'service_run_deleted',
          cascadeTargets: [
            'service_participants',
            'speaker_assignments',
            'speaker_suggestions',
            'archive_participant_refs',
            'archive_search_participant_indexes'
          ]
        },
        now
      )
      generationsRecorded += 1
    }

    // Delete in dependency order (assignments → suggestions → participants).
    const assignmentsDeleted = tx
      .delete(speakerAssignments)
      .where(eq(speakerAssignments.serviceRunId, serviceRunId))
      .run().changes
    const suggestionsDeleted = tx
      .delete(speakerSuggestions)
      .where(eq(speakerSuggestions.serviceRunId, serviceRunId))
      .run().changes
    const participantsDeleted = tx
      .delete(serviceParticipants)
      .where(eq(serviceParticipants.serviceRunId, serviceRunId))
      .run().changes

    return {
      participantsDeleted,
      assignmentsDeleted,
      suggestionsDeleted,
      generationsRecorded
    }
  })
  return result
}

// ---------- Utility exports ----------

/**
 * Deterministic guard that fires the same rule as
 * `personRoleSchema` — kept as a plain function so callers that only need
 * a boolean don't need to import Zod.
 */
export function isPersonRole(candidate: string): candidate is PersonRole {
  return (PERSON_ROLE_ALLOWLIST as readonly string[]).includes(candidate)
}

/**
 * Detect whether a participant survives (i.e. `personId` was not nulled by
 * a hard-delete or a live person row still exists). Useful for archive
 * resolvers.
 */
export async function participantHasResolvablePerson(participantId: string): Promise<boolean> {
  const db = getDb()
  const row = db
    .select({ personId: serviceParticipants.personId })
    .from(serviceParticipants)
    .where(eq(serviceParticipants.id, participantId))
    .get()
  if (!row || !row.personId) return false
  const person = db.select().from(persons).where(eq(persons.id, row.personId)).get()
  return Boolean(person && person.status !== 'DELETED')
}
