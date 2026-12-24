/**
 * VRS-277 — reviewed identity repository: create/rename/merge/split/tombstone
 * person, participants, append-only assignments, transactional accept/reject,
 * STALE-on-supersede, consent grant/revoke, deletion generation bookkeeping,
 * cascade off serviceRun, and `purgeSpeakerIdentityForRun` wiring.
 */

import type {
  ReviewClusterIdentityInput,
  SpeakerAssignment
} from '../../../src/shared/speakerIdentity'
import { eq } from 'drizzle-orm'
import {
  closeActiveTestDatabase,
  createTestDatabase,
  getActiveTestSqlite
} from '../db/testDatabase'
import { getDb } from '../../../src/db/db'
import { discardRun, endRun, startRun } from '../../../src/db/repositories/serviceEventRepository'
import {
  completeDiarizationRun,
  startDiarizationRun,
  supersedeCurrentDiarizationRun
} from '../../../src/db/repositories/diarizationRepository'
import {
  changeDirectoryPerson,
  acceptSuggestion,
  appendAssignment,
  correctAssignment,
  createPerson,
  createServiceParticipant,
  createSuggestion,
  currentDeletionGeneration,
  getServiceParticipant,
  grantVoiceEnrollmentConsent,
  hardDeletePerson,
  linkParticipantToPerson,
  listAssignmentsForRun,
  listConsentsForPerson,
  listDeletionGenerations,
  listParticipantsForRun,
  listPersons,
  listSuggestionsForRun,
  markSuggestionsStaleForDiarizationRun,
  mergePerson,
  purgeSpeakerIdentityForRun,
  rejectSuggestion,
  reviewClusterIdentity,
  revokeVoiceEnrollmentConsent,
  splitPerson,
  tombstonePerson,
  updatePerson
} from '../../../src/db/repositories/speakerIdentityRepository'
import { purgeServiceUnderstandingForRun } from '../../../src/db/repositories/serviceUnderstandingPurge'
import {
  persons,
  serviceParticipants,
  speakerAssignments,
  speakerClusters,
  speakerSuggestions,
  speakerTurns,
  voiceEnrollmentConsents
} from '../../../src/db/schema'

async function openRun(): Promise<Awaited<ReturnType<typeof startRun>>> {
  return startRun({ title: 'Speaker identity repo', startSource: 'EXPLICIT' })
}

async function seedRunWithDiarization(label = 'unknown'): Promise<{
  runId: string
  diarizationRunId: string
  clusterId: string
}> {
  const run = await openRun()
  const diarization = await startDiarizationRun({
    serviceRunId: run.id,
    recordingId: 'rec-1',
    profileId: 'manual_baseline',
    analysisRunId: null,
    sourceHashes: {}
  })
  await completeDiarizationRun(diarization.id, {
    status: 'COMPLETE',
    clusters: [{ label, anonymous: true, sourceTurnCount: 1 }],
    turns: [
      {
        speakerClusterIndex: 0,
        source: 'auto',
        transcriptSegmentIds: ['seg-1'],
        startServiceUs: 0,
        endServiceUs: 1_000_000,
        overlap: false,
        gapAfterUs: null,
        confidence: null,
        notes: null
      }
    ]
  })
  const db = getDb()
  const cluster = db
    .select()
    .from(speakerClusters)
    .where(eq(speakerClusters.diarizationRunId, diarization.id))
    .get()
  return {
    runId: run.id,
    diarizationRunId: diarization.id,
    clusterId: cluster!.id
  }
}

describe('speakerIdentityRepository (VRS-277)', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
  })
  afterEach(() => {
    closeActiveTestDatabase()
  })

  describe('reviewClusterIdentity (VRS-453)', () => {
    async function setup(): Promise<Omit<ReviewClusterIdentityInput, 'change'>> {
      const { runId, diarizationRunId, clusterId } = await seedRunWithDiarization('speaker_1')
      await endRun(runId)
      return {
        serviceRunId: runId,
        diarizationRunId,
        clusterId,
        expectedAssignmentId: null,
        expectedPersonId: null
      }
    }

    it('refreshes two retained services on rename and merge while keeping local labels', async () => {
      const { archiveService, finalizeArchive } = await import('../../../src/shared/serviceArchive')
      const { upsertArchivedService } =
        await import('../../../src/db/repositories/serviceArchiveRepository')
      const { findContextMatches } = await import('../../../src/main/knowledgeGraph/archiveSearch')
      const { projectNext } = await import('../../../src/main/knowledgeGraph/graphRepository')
      const db = getActiveTestSqlite()!
      const a = await createPerson({ displayName: 'Red' })
      const b = await createPerson({ displayName: 'Green' })
      for (let i = 0; i < 2; i++) {
        const target = await setup()
        upsertArchivedService(
          finalizeArchive(
            archiveService({ serviceRunId: target.serviceRunId, retentionMode: 'SAVE_LOCAL' })
          )
        )
        await reviewClusterIdentity({ ...target, change: { kind: 'link', personId: a.id } })
      }
      const drain = (): void => {
        while (projectNext(db)) {
          /* drain */
        }
      }
      drain()
      expect(findContextMatches(db, 'Red')).toHaveLength(2)
      await updatePerson(a.id, { displayName: 'Blue' })
      expect(findContextMatches(db, 'Red')).toEqual([])
      drain()
      expect(findContextMatches(db, 'Blue')).toHaveLength(2)
      await mergePerson(a.id, b.id)
      expect(findContextMatches(db, 'Blue')).toEqual([])
      drain()
      expect(findContextMatches(db, 'Green')).toHaveLength(2)
      expect(
        db
          .prepare('SELECT display_label FROM service_participants WHERE person_id=?')
          .pluck()
          .all(b.id)
      ).toEqual(['Red', 'Red'])
    })

    it('links by ID among duplicates, keeps a service rename and unlinks without changing voice data', async () => {
      const target = await setup()
      const db = getDb()
      const turns = db.select().from(speakerTurns).all()
      await createPerson({ displayName: 'Alex' })
      const chosen = await createPerson({ displayName: 'Alex' })
      const linked = await reviewClusterIdentity({
        ...target,
        change: { kind: 'link', personId: chosen.id }
      })
      expect(await getServiceParticipant(linked.serviceParticipantId)).toMatchObject({
        kind: 'PERSON_LINKED',
        personId: chosen.id,
        displayLabel: 'Alex'
      })
      const renamed = await reviewClusterIdentity({
        ...target,
        expectedAssignmentId: linked.id,
        expectedPersonId: chosen.id,
        change: { kind: 'name', displayLabel: ' Guest ' }
      })
      expect(renamed.supersedesAssignmentId).toBe(linked.id)
      expect(await getServiceParticipant(renamed.serviceParticipantId)).toMatchObject({
        displayLabel: 'Guest',
        personId: chosen.id
      })
      const unlinked = await reviewClusterIdentity({
        ...target,
        expectedAssignmentId: renamed.id,
        expectedPersonId: chosen.id,
        change: { kind: 'unlink' }
      })
      expect(unlinked.supersedesAssignmentId).toBe(renamed.id)
      expect(await getServiceParticipant(unlinked.serviceParticipantId)).toMatchObject({
        kind: 'ANONYMOUS',
        displayLabel: 'Guest',
        personId: null
      })
      expect((await listPersons()).map((p) => p.displayName)).toEqual(['Alex', 'Alex'])
      expect(db.select().from(speakerTurns).all()).toEqual(turns)
      expect(db.select().from(voiceEnrollmentConsents).all()).toEqual([])
      expect(db.select().from(speakerSuggestions).all()).toEqual([])
      expect(await listDeletionGenerations()).toEqual([])
    })

    it('keeps distinct same-name people on successive assignments and skips unchanged reviews', async () => {
      const target = await setup()
      const change = { kind: 'create', displayName: 'Alex' } as const
      const first = await reviewClusterIdentity({ ...target, change })
      const original = await getServiceParticipant(first.serviceParticipantId)
      const second = await reviewClusterIdentity({
        ...target,
        change,
        expectedAssignmentId: first.id,
        expectedPersonId: original!.personId
      })
      const current = await getServiceParticipant(second.serviceParticipantId)
      expect(current!.personId).not.toBe(original!.personId)
      expect(current!.displayLabel).toBe(original!.displayLabel)
      expect(await getServiceParticipant(first.serviceParticipantId)).toEqual(original)
      expect(
        await reviewClusterIdentity({
          ...target,
          expectedAssignmentId: second.id,
          expectedPersonId: current!.personId,
          change: { kind: 'link', personId: current!.personId! }
        })
      ).toEqual(second)
      expect(await listParticipantsForRun(target.serviceRunId)).toHaveLength(2)
      expect(await listAssignmentsForRun(target.serviceRunId)).toEqual([first, second])
    })

    it('creates a person and corrects only the cluster, preserving a shared turn participant', async () => {
      const target = await setup()
      const original = await reviewClusterIdentity({
        ...target,
        change: { kind: 'name', displayLabel: 'Reader' }
      })
      expect(await listPersons()).toEqual([])
      const turn = getDb().select().from(speakerTurns).get()!
      const override = await appendAssignment({
        serviceRunId: target.serviceRunId,
        diarizationRunId: target.diarizationRunId,
        scope: 'TURN',
        speakerTurnId: turn.id,
        serviceParticipantId: original.serviceParticipantId
      })
      const corrected = await reviewClusterIdentity({
        ...target,
        expectedAssignmentId: original.id,
        change: { kind: 'create', displayName: 'Jordan' }
      })
      const [person] = await listPersons()
      expect(corrected.supersedesAssignmentId).toBe(original.id)
      expect(corrected.serviceParticipantId).not.toBe(original.serviceParticipantId)
      expect(await getServiceParticipant(corrected.serviceParticipantId)).toMatchObject({
        personId: person!.id,
        displayLabel: 'Jordan'
      })
      expect(await getServiceParticipant(override.serviceParticipantId)).toMatchObject({
        personId: null,
        displayLabel: 'Reader'
      })
      expect(await listAssignmentsForRun(target.serviceRunId)).toEqual([
        original,
        override,
        corrected
      ])
      expect(await listConsentsForPerson(person!.id)).toEqual([])
      expect(await listSuggestionsForRun(target.serviceRunId)).toEqual([])
    })

    it('rolls back both new rows if writing the assignment fails', async () => {
      const target = await setup()
      getActiveTestSqlite()!.exec(
        "CREATE TRIGGER fail_assignment BEFORE INSERT ON speaker_assignments BEGIN SELECT RAISE(ABORT, 'assignment failed'); END"
      )
      await expect(
        reviewClusterIdentity({ ...target, change: { kind: 'create', displayName: 'New' } })
      ).rejects.toThrow(/assignment failed/)
      expect(await listPersons()).toEqual([])
      expect(await listParticipantsForRun(target.serviceRunId)).toEqual([])
      expect(await listAssignmentsForRun(target.serviceRunId)).toEqual([])
    })

    it('rejects stale assignment and person snapshots even when the link changed in place', async () => {
      const target = await setup()
      const assignment = await reviewClusterIdentity({
        ...target,
        change: { kind: 'name', displayLabel: 'Local' }
      })
      const change = { kind: 'create', displayName: 'New' } as const
      await expect(reviewClusterIdentity({ ...target, change })).rejects.toThrow(
        /assignment changed/
      )
      const person = await createPerson({ displayName: 'Other' })
      await linkParticipantToPerson(assignment.serviceParticipantId, person.id)
      await expect(
        reviewClusterIdentity({ ...target, expectedAssignmentId: assignment.id, change })
      ).rejects.toThrow(/person changed/)
      expect(await listPersons()).toEqual([person])
      expect(await listAssignmentsForRun(target.serviceRunId)).toEqual([assignment])
    })

    it('rejects missing, tombstoned and deleted people', async () => {
      const target = await setup()
      const person = await createPerson({ displayName: 'Old' })
      const link = (personId: string): Promise<SpeakerAssignment> =>
        reviewClusterIdentity({ ...target, change: { kind: 'link', personId } })
      await expect(link('missing')).rejects.toThrow(/active person/)
      await tombstonePerson(person.id)
      await expect(link(person.id)).rejects.toThrow(/active person/)
      await hardDeletePerson(person.id)
      await expect(link(person.id)).rejects.toThrow(/active person/)
      expect(await listParticipantsForRun(target.serviceRunId)).toEqual([])
    })

    it('refuses live services, unknown or overlapping speakers and outdated analyses', async () => {
      const { runId, diarizationRunId, clusterId } = await seedRunWithDiarization()
      const review = (): Promise<SpeakerAssignment> =>
        reviewClusterIdentity({
          serviceRunId: runId,
          diarizationRunId,
          clusterId,
          expectedAssignmentId: null,
          expectedPersonId: null,
          change: { kind: 'create', displayName: 'New' }
        })
      await expect(review()).rejects.toThrow(/ended service/)
      await endRun(runId)
      await expect(review()).rejects.toThrow(/individual speaker/)
      getDb().update(speakerClusters).set({ label: 'speaker_1' }).run()
      getDb().update(speakerTurns).set({ overlap: true }).run()
      await expect(review()).rejects.toThrow(/individual speaker/)
      await supersedeCurrentDiarizationRun(runId)
      await expect(review()).rejects.toThrow(/current completed/)
      expect(await listPersons()).toEqual([])
    })
  })

  // ---------- Person CRUD ----------

  describe('person CRUD', () => {
    it('creates two people with duplicate displayName without a unique-constraint failure', async () => {
      const a = await createPerson({ displayName: 'Sarah' })
      const b = await createPerson({ displayName: 'Sarah' })
      expect(a.id).not.toBe(b.id)
      expect(a.displayName).toBe('Sarah')
      expect(b.displayName).toBe('Sarah')
    })

    it('rename bumps updatedAt but does not touch deletionGeneration', async () => {
      const person = await createPerson({ displayName: 'Old Name' })
      expect(person.deletionGeneration).toBe(0)
      const renamed = await updatePerson(person.id, { displayName: 'New Name' })
      expect(renamed.displayName).toBe('New Name')
      expect(renamed.deletionGeneration).toBe(0)
      expect(renamed.updatedAt.getTime()).toBeGreaterThanOrEqual(person.updatedAt.getTime())
    })

    it('createPerson refuses smuggled sensitive/biometric fields via unknown cast', async () => {
      await expect(
        createPerson({ displayName: 'X', embedding: 'aGk=' } as unknown as {
          displayName: string
        })
      ).rejects.toThrow(/biometric/)
      await expect(
        createPerson({ displayName: 'X', theology: 'baptist' } as unknown as {
          displayName: string
        })
      ).rejects.toThrow(/sensitive-trait/)
    })

    it('updatePerson refuses smuggled sensitive/biometric fields', async () => {
      const person = await createPerson({ displayName: 'X' })
      await expect(
        updatePerson(person.id, { voiceprint: 'x' } as unknown as { displayName: string })
      ).rejects.toThrow(/biometric/)
    })

    it('updatePerson rejects update on non-ACTIVE person', async () => {
      const person = await createPerson({ displayName: 'X' })
      await tombstonePerson(person.id)
      await expect(updatePerson(person.id, { displayName: 'Y' })).rejects.toThrow(
        /status is TOMBSTONED/
      )
    })
  })

  // ---------- Merge / split / tombstone ----------

  describe('merge / split / tombstone', () => {
    it('merge tombstones source, rewrites participants, preserves assignment ids', async () => {
      const { runId, diarizationRunId, clusterId } = await seedRunWithDiarization()
      const source = await createPerson({ displayName: 'Alice Duplicate' })
      const target = await createPerson({ displayName: 'Alice Real' })
      const participant = await createServiceParticipant({
        serviceRunId: runId,
        kind: 'PERSON_LINKED',
        personId: source.id,
        displayLabel: 'Alice'
      })
      const assignment = await appendAssignment({
        serviceRunId: runId,
        diarizationRunId,
        serviceParticipantId: participant.id,
        scope: 'CLUSTER',
        speakerClusterId: clusterId,
        source: 'reviewer'
      })

      const merged = await mergePerson(source.id, target.id)
      expect(merged.status).toBe('TOMBSTONED')
      expect(merged.mergedIntoPersonId).toBe(target.id)
      expect(merged.deletionGeneration).toBeGreaterThanOrEqual(1)

      const [participantAfter] = await listParticipantsForRun(runId)
      expect(participantAfter!.personId).toBe(target.id)

      const [assignmentAfter] = await listAssignmentsForRun(runId)
      expect(assignmentAfter!.id).toBe(assignment.id) // Same historical id
      expect(assignmentAfter!.serviceParticipantId).toBe(participant.id)

      const generation = await currentDeletionGeneration('PERSON', source.id)
      expect(generation).toBeGreaterThanOrEqual(1)
    })

    it('checks both people before moving archive links without recognition or voice consent', async () => {
      const { runId, diarizationRunId, clusterId } = await seedRunWithDiarization()
      const a = await createPerson({ displayName: 'Alex' })
      const b = await createPerson({ displayName: 'Alex' })
      const snapshot = ({
        id,
        displayName,
        role,
        updatedAt,
        deletionGeneration
      }: typeof a): import('../../../src/shared/speakerIdentity/directory').DirectoryPerson => ({
        id,
        displayName,
        role,
        updatedAt,
        deletionGeneration,
        status: 'ACTIVE' as const
      })
      const participant = await createServiceParticipant({
        serviceRunId: runId,
        kind: 'PERSON_LINKED',
        personId: a.id,
        displayLabel: 'Local host'
      })
      await grantVoiceEnrollmentConsent({
        personId: a.id,
        purpose: 'speaker.recognition.local',
        profileVersion: 'v1'
      })
      await createSuggestion({
        serviceRunId: runId,
        diarizationRunId,
        speakerClusterId: clusterId,
        suggestedPersonId: a.id,
        origin: 'manual_hint'
      })
      const change = {
        kind: 'merge',
        source: snapshot(a),
        keep: snapshot(b),
        confirmed: true
      } as const
      const renamed = await changeDirectoryPerson({
        kind: 'rename',
        source: change.keep,
        name: 'Alex B'
      })
      await expect(changeDirectoryPerson(change)).rejects.toThrow(/directory changed/)
      await expect(
        changeDirectoryPerson({
          ...change,
          keep: snapshot(renamed),
          source: { ...change.source, displayName: 'Old name' }
        })
      ).rejects.toThrow(/directory changed/)
      await expect(
        changeDirectoryPerson({ kind: 'rename', source: change.keep, name: 'Overwrite' })
      ).rejects.toThrow(/directory changed/)
      expect((await listConsentsForPerson(a.id))[0]?.status).toBe('GRANTED')
      expect((await getServiceParticipant(participant.id))?.personId).toBe(a.id)
      await changeDirectoryPerson({ ...change, keep: snapshot(renamed) })
      expect((await listConsentsForPerson(a.id))[0]?.status).toBe('REVOKED')
      expect(await listConsentsForPerson(b.id)).toEqual([])
      expect(
        getDb()
          .select()
          .from(serviceParticipants)
          .where(eq(serviceParticipants.id, participant.id))
          .get()
      ).toMatchObject({ displayLabel: 'Local host', personId: b.id, reviewOnly: true })
      expect((await listSuggestionsForRun(runId))[0]).toMatchObject({
        status: 'STALE',
        suggestedPersonId: a.id
      })
      await expect(changeDirectoryPerson({ ...change, keep: snapshot(renamed) })).rejects.toThrow(
        /non-ACTIVE/
      )
    })
    it('merge into self is rejected', async () => {
      const p = await createPerson({ displayName: 'A' })
      await expect(mergePerson(p.id, p.id)).rejects.toThrow(/into itself/)
    })

    it('split re-targets only the participants the reviewer explicitly moves', async () => {
      const { runId } = await seedRunWithDiarization()
      const source = await createPerson({ displayName: 'Ambiguous' })
      const p1 = await createServiceParticipant({
        serviceRunId: runId,
        kind: 'PERSON_LINKED',
        personId: source.id,
        displayLabel: 'A1'
      })
      const p2 = await createServiceParticipant({
        serviceRunId: runId,
        kind: 'PERSON_LINKED',
        personId: source.id,
        displayLabel: 'A2'
      })
      const p3 = await createServiceParticipant({
        serviceRunId: runId,
        kind: 'PERSON_LINKED',
        personId: source.id,
        displayLabel: 'A3'
      })

      const { source: sourceAfter, created } = await splitPerson({
        sourcePersonId: source.id,
        newPersonInput: { displayName: 'New Split' },
        participantIdsToMove: [p3.id]
      })
      expect(sourceAfter.status).toBe('ACTIVE')
      expect(sourceAfter.deletionGeneration).toBe(1)
      expect(created.displayName).toBe('New Split')

      const participants = await listParticipantsForRun(runId)
      expect(participants.find((p) => p.id === p1.id)?.personId).toBe(source.id)
      expect(participants.find((p) => p.id === p2.id)?.personId).toBe(source.id)
      expect(participants.find((p) => p.id === p3.id)?.personId).toBe(created.id)

      const generations = await listDeletionGenerations({
        scope: 'PERSON',
        scopeId: source.id
      })
      expect(generations[0]!.reason).toBe('person_split')
    })

    it('tombstone bumps deletion generation and blocks further updates', async () => {
      const person = await createPerson({ displayName: 'To Tombstone' })
      const tombstoned = await tombstonePerson(person.id)
      expect(tombstoned.status).toBe('TOMBSTONED')
      expect(tombstoned.deletionGeneration).toBe(1)
      const generations = await listDeletionGenerations({ scope: 'PERSON', scopeId: person.id })
      expect(generations).toHaveLength(1)
      expect(generations[0]!.reason).toBe('person_tombstoned')
    })

    it('hard-delete flips participants to ANONYMOUS and preserves assignment history', async () => {
      const { runId, diarizationRunId, clusterId } = await seedRunWithDiarization()
      const person = await createPerson({ displayName: 'To Hard Delete' })
      const participant = await createServiceParticipant({
        serviceRunId: runId,
        kind: 'PERSON_LINKED',
        personId: person.id,
        displayLabel: 'HD'
      })
      const assignment = await appendAssignment({
        serviceRunId: runId,
        diarizationRunId,
        serviceParticipantId: participant.id,
        scope: 'CLUSTER',
        speakerClusterId: clusterId,
        source: 'reviewer'
      })

      const deleted = await hardDeletePerson(person.id)
      expect(deleted.status).toBe('DELETED')
      expect(deleted.displayName).toContain('deleted_person_')

      const [pAfter] = await listParticipantsForRun(runId)
      expect(pAfter!.kind).toBe('ANONYMOUS')
      expect(pAfter!.personId).toBeNull()

      const [aAfter] = await listAssignmentsForRun(runId)
      expect(aAfter!.id).toBe(assignment.id)
      expect(aAfter!.serviceParticipantId).toBe(participant.id)

      const generation = await currentDeletionGeneration('PERSON', person.id)
      expect(generation).toBeGreaterThanOrEqual(1)
    })

    it('hard-delete revokes GRANTED consents and bumps CONSENT deletion generations', async () => {
      const person = await createPerson({ displayName: 'Consented' })
      const consent = await grantVoiceEnrollmentConsent({
        personId: person.id,
        purpose: 'speaker.recognition.local',
        profileVersion: 'v1'
      })
      expect(consent.status).toBe('GRANTED')

      await hardDeletePerson(person.id)

      const consents = await listConsentsForPerson(person.id)
      expect(consents).toHaveLength(1)
      expect(consents[0]!.status).toBe('REVOKED')
      expect(consents[0]!.deletionGenerationOnRevoke).toBeGreaterThanOrEqual(1)

      const consentGens = await listDeletionGenerations({
        scope: 'CONSENT',
        scopeId: consent.id
      })
      expect(consentGens).toHaveLength(1)
      expect(consentGens[0]!.reason).toBe('consent_revoked')
    })
  })

  // ---------- Participant + collision guard ----------

  describe('service participant', () => {
    it('accepts an anonymous participant with a sensible label', async () => {
      const run = await openRun()
      const p = await createServiceParticipant({
        serviceRunId: run.id,
        kind: 'ANONYMOUS',
        displayLabel: 'Participant A'
      })
      expect(p.kind).toBe('ANONYMOUS')
      expect(p.personId).toBeNull()
    })

    it('rejects a display label that collides with an anonymous cluster label', async () => {
      const run = await openRun()
      for (const bad of ['unknown', 'speaker_a', 'cluster_x']) {
        await expect(
          createServiceParticipant({
            serviceRunId: run.id,
            kind: 'ANONYMOUS',
            displayLabel: bad
          })
        ).rejects.toThrow(/must not be empty|match unknown|invalid/)
      }
    })

    it('linkParticipantToPerson flips kind and personId', async () => {
      const run = await openRun()
      const person = await createPerson({ displayName: 'Link Me' })
      const participant = await createServiceParticipant({
        serviceRunId: run.id,
        kind: 'ANONYMOUS',
        displayLabel: 'Link A'
      })
      const linked = await linkParticipantToPerson(participant.id, person.id)
      expect(linked.kind).toBe('PERSON_LINKED')
      expect(linked.personId).toBe(person.id)

      const unlinked = await linkParticipantToPerson(participant.id, null)
      expect(unlinked.kind).toBe('ANONYMOUS')
      expect(unlinked.personId).toBeNull()
    })
  })

  // ---------- Append / correct assignment ----------

  describe('speaker assignment', () => {
    it('appendAssignment refuses invalid scope/id combinations', async () => {
      const { runId, diarizationRunId, clusterId } = await seedRunWithDiarization()
      const person = await createPerson({ displayName: 'A' })
      const participant = await createServiceParticipant({
        serviceRunId: runId,
        kind: 'PERSON_LINKED',
        personId: person.id,
        displayLabel: 'X'
      })
      await expect(
        appendAssignment({
          serviceRunId: runId,
          diarizationRunId,
          serviceParticipantId: participant.id,
          scope: 'CLUSTER',
          speakerClusterId: null,
          source: 'reviewer'
        })
      ).rejects.toThrow(/CLUSTER assignment/)
      await expect(
        appendAssignment({
          serviceRunId: runId,
          diarizationRunId,
          serviceParticipantId: participant.id,
          scope: 'TURN',
          speakerTurnId: null,
          source: 'reviewer'
        })
      ).rejects.toThrow(/TURN assignment/)
      // suggestion_accepted must go through acceptSuggestion — public append rejects it.
      await expect(
        appendAssignment({
          serviceRunId: runId,
          diarizationRunId,
          serviceParticipantId: participant.id,
          scope: 'CLUSTER',
          speakerClusterId: clusterId,
          source: 'suggestion_accepted' as 'reviewer'
        })
      ).rejects.toThrow(/acceptSuggestion/)
    })

    it('appendAssignment refuses a participant from a different service run', async () => {
      const first = await seedRunWithDiarization()
      await endRun(first.runId)
      const other = await openRun()
      const person = await createPerson({ displayName: 'Cross' })
      const otherParticipant = await createServiceParticipant({
        serviceRunId: other.id,
        kind: 'PERSON_LINKED',
        personId: person.id,
        displayLabel: 'Other'
      })
      await expect(
        appendAssignment({
          serviceRunId: first.runId,
          diarizationRunId: first.diarizationRunId,
          serviceParticipantId: otherParticipant.id,
          scope: 'CLUSTER',
          speakerClusterId: first.clusterId,
          source: 'reviewer'
        })
      ).rejects.toThrow(/service run/)
    })

    it('correctAssignment appends a new row with supersedesAssignmentId (append-only)', async () => {
      const { runId, diarizationRunId, clusterId } = await seedRunWithDiarization()
      const person = await createPerson({ displayName: 'A' })
      const p1 = await createServiceParticipant({
        serviceRunId: runId,
        kind: 'PERSON_LINKED',
        personId: person.id,
        displayLabel: 'P1'
      })
      const p2 = await createServiceParticipant({
        serviceRunId: runId,
        kind: 'PERSON_LINKED',
        personId: person.id,
        displayLabel: 'P2'
      })
      const first = await appendAssignment({
        serviceRunId: runId,
        diarizationRunId,
        serviceParticipantId: p1.id,
        scope: 'CLUSTER',
        speakerClusterId: clusterId,
        source: 'reviewer'
      })
      const correction = await correctAssignment({
        supersedesAssignmentId: first.id,
        serviceParticipantId: p2.id
      })
      expect(correction.supersedesAssignmentId).toBe(first.id)
      expect(correction.serviceParticipantId).toBe(p2.id)

      const all = await listAssignmentsForRun(runId)
      expect(all).toHaveLength(2)
      // Source row untouched.
      const original = all.find((a) => a.id === first.id)
      expect(original!.serviceParticipantId).toBe(p1.id)
      expect(original!.supersedesAssignmentId).toBeNull()
    })
  })

  // ---------- Suggestion accept/reject transactional ----------

  describe('suggestion accept / reject', () => {
    it('acceptSuggestion writes assignment and updates suggestion in one transaction', async () => {
      const { runId, diarizationRunId, clusterId } = await seedRunWithDiarization()
      const person = await createPerson({ displayName: 'Suggested' })
      const participant = await createServiceParticipant({
        serviceRunId: runId,
        kind: 'PERSON_LINKED',
        personId: person.id,
        displayLabel: 'SP'
      })
      const suggestion = await createSuggestion({
        serviceRunId: runId,
        diarizationRunId,
        speakerClusterId: clusterId,
        suggestedPersonId: person.id,
        origin: 'manual_hint'
      })
      const { suggestion: accepted, assignment } = await acceptSuggestion({
        suggestionId: suggestion.id,
        serviceParticipantId: participant.id
      })
      expect(accepted.status).toBe('ACCEPTED')
      expect(accepted.acceptedAssignmentId).toBe(assignment.id)
      expect(assignment.source).toBe('suggestion_accepted')
      expect(assignment.acceptedFromSuggestionId).toBe(suggestion.id)
      expect(assignment.speakerClusterId).toBe(clusterId)
    })

    it('acceptSuggestion refuses non-PENDING statuses (STALE, ACCEPTED, REJECTED)', async () => {
      const { runId, diarizationRunId, clusterId } = await seedRunWithDiarization()
      const person = await createPerson({ displayName: 'S' })
      const participant = await createServiceParticipant({
        serviceRunId: runId,
        kind: 'PERSON_LINKED',
        personId: person.id,
        displayLabel: 'Q'
      })
      const s1 = await createSuggestion({
        serviceRunId: runId,
        diarizationRunId,
        speakerClusterId: clusterId,
        suggestedPersonId: person.id,
        origin: 'manual_hint'
      })
      const s2 = await createSuggestion({
        serviceRunId: runId,
        diarizationRunId,
        speakerClusterId: clusterId,
        suggestedPersonId: person.id,
        origin: 'manual_hint'
      })
      await rejectSuggestion(s1.id, 'wrong_person')
      await expect(
        acceptSuggestion({ suggestionId: s1.id, serviceParticipantId: participant.id })
      ).rejects.toThrow(/only PENDING/)
      // Second accept goes through, then second accept fails.
      await acceptSuggestion({ suggestionId: s2.id, serviceParticipantId: participant.id })
      await expect(
        acceptSuggestion({ suggestionId: s2.id, serviceParticipantId: participant.id })
      ).rejects.toThrow(/only PENDING/)
    })

    it('acceptSuggestion refuses participant that does not belong to the same run', async () => {
      const first = await seedRunWithDiarization()
      // Only one ACTIVE run is allowed at a time — end the first before opening the second.
      await endRun(first.runId)
      const other = await openRun()
      const person = await createPerson({ displayName: 'S' })
      const otherParticipant = await createServiceParticipant({
        serviceRunId: other.id,
        kind: 'PERSON_LINKED',
        personId: person.id,
        displayLabel: 'Other'
      })
      const suggestion = await createSuggestion({
        serviceRunId: first.runId,
        diarizationRunId: first.diarizationRunId,
        speakerClusterId: first.clusterId,
        suggestedPersonId: person.id,
        origin: 'manual_hint'
      })
      await expect(
        acceptSuggestion({
          suggestionId: suggestion.id,
          serviceParticipantId: otherParticipant.id
        })
      ).rejects.toThrow(/service run/)
    })
  })

  // ---------- STALE on supersede ----------

  describe('suggestions go STALE on diarization SUPERSEDED', () => {
    it('markSuggestionsStaleForDiarizationRun is idempotent and status-scoped', async () => {
      const { runId, diarizationRunId, clusterId } = await seedRunWithDiarization()
      const person = await createPerson({ displayName: 'S' })
      const s1 = await createSuggestion({
        serviceRunId: runId,
        diarizationRunId,
        speakerClusterId: clusterId,
        suggestedPersonId: person.id,
        origin: 'manual_hint'
      })
      await createSuggestion({
        serviceRunId: runId,
        diarizationRunId,
        speakerClusterId: clusterId,
        suggestedPersonId: person.id,
        origin: 'manual_hint'
      })
      await rejectSuggestion(s1.id, 'ambiguous')

      const changed1 = await markSuggestionsStaleForDiarizationRun(diarizationRunId)
      expect(changed1).toBe(1) // only remaining PENDING
      const after = await listSuggestionsForRun(runId)
      const statuses = after.map((s) => s.status).sort()
      expect(statuses).toEqual(['REJECTED', 'STALE'])

      const changed2 = await markSuggestionsStaleForDiarizationRun(diarizationRunId)
      expect(changed2).toBe(0)
    })

    it('starting a new diarization run automatically stales prior PENDING suggestions', async () => {
      const { runId, diarizationRunId, clusterId } = await seedRunWithDiarization()
      const person = await createPerson({ displayName: 'S' })
      const pending = await createSuggestion({
        serviceRunId: runId,
        diarizationRunId,
        speakerClusterId: clusterId,
        suggestedPersonId: person.id,
        origin: 'manual_hint'
      })
      // Regenerate diarization — this transitions the CURRENT run to SUPERSEDED.
      const v2 = await startDiarizationRun({
        serviceRunId: runId,
        recordingId: 'rec-1',
        profileId: 'manual_baseline',
        analysisRunId: null,
        sourceHashes: { transcript: 'rev-2' }
      })
      await completeDiarizationRun(v2.id, { status: 'COMPLETE' })

      const suggestions = await listSuggestionsForRun(runId)
      const target = suggestions.find((s) => s.id === pending.id)
      expect(target?.status).toBe('STALE')
    })

    it('supersedeCurrentDiarizationRun stales prior PENDING suggestions', async () => {
      const { runId, diarizationRunId, clusterId } = await seedRunWithDiarization()
      const person = await createPerson({ displayName: 'S' })
      const pending = await createSuggestion({
        serviceRunId: runId,
        diarizationRunId,
        speakerClusterId: clusterId,
        suggestedPersonId: person.id,
        origin: 'manual_hint'
      })
      await supersedeCurrentDiarizationRun(runId, 'recording deleted')
      const [after] = await listSuggestionsForRun(runId, { status: 'STALE' })
      expect(after?.id).toBe(pending.id)
    })
  })

  // ---------- Consent ----------

  describe('voice enrollment consent', () => {
    it('grant + revoke bumps a CONSENT-scoped deletion generation', async () => {
      const person = await createPerson({ displayName: 'C' })
      const consent = await grantVoiceEnrollmentConsent({
        personId: person.id,
        purpose: 'speaker.recognition.local',
        profileVersion: 'recognition-profile-v1'
      })
      expect(consent.status).toBe('GRANTED')
      const revoked = await revokeVoiceEnrollmentConsent(consent.id)
      expect(revoked.status).toBe('REVOKED')
      expect(revoked.revokedAt).not.toBeNull()
      expect(revoked.deletionGenerationOnRevoke).toBe(1)
      const generation = await currentDeletionGeneration('CONSENT', consent.id)
      expect(generation).toBe(1)
    })

    it('a re-grant is a new row (audit trail preserved)', async () => {
      const person = await createPerson({ displayName: 'C' })
      const first = await grantVoiceEnrollmentConsent({
        personId: person.id,
        purpose: 'speaker.recognition.local',
        profileVersion: 'v1'
      })
      await revokeVoiceEnrollmentConsent(first.id)
      const second = await grantVoiceEnrollmentConsent({
        personId: person.id,
        purpose: 'speaker.recognition.local',
        profileVersion: 'v2'
      })
      const list = await listConsentsForPerson(person.id)
      expect(list).toHaveLength(2)
      expect(list.find((c) => c.id === first.id)!.status).toBe('REVOKED')
      expect(list.find((c) => c.id === second.id)!.status).toBe('GRANTED')
    })

    it('revoking an already-revoked consent is rejected', async () => {
      const person = await createPerson({ displayName: 'C' })
      const consent = await grantVoiceEnrollmentConsent({
        personId: person.id,
        purpose: 'speaker.recognition.local',
        profileVersion: 'v1'
      })
      await revokeVoiceEnrollmentConsent(consent.id)
      await expect(revokeVoiceEnrollmentConsent(consent.id)).rejects.toThrow(/status is REVOKED/)
    })

    it('grant on a DELETED person is rejected', async () => {
      const person = await createPerson({ displayName: 'C' })
      await hardDeletePerson(person.id)
      await expect(
        grantVoiceEnrollmentConsent({
          personId: person.id,
          purpose: 'speaker.recognition.local',
          profileVersion: 'v1'
        })
      ).rejects.toThrow(/DELETED person/)
    })
  })

  // ---------- Cascade + purge ----------

  describe('cascade + purge', () => {
    it('discardRun (service run cascade) removes participants/assignments/suggestions but leaves persons + consents', async () => {
      const { runId, diarizationRunId, clusterId } = await seedRunWithDiarization()
      const person = await createPerson({ displayName: 'Alive' })
      const participant = await createServiceParticipant({
        serviceRunId: runId,
        kind: 'PERSON_LINKED',
        personId: person.id,
        displayLabel: 'Q'
      })
      await appendAssignment({
        serviceRunId: runId,
        diarizationRunId,
        serviceParticipantId: participant.id,
        scope: 'CLUSTER',
        speakerClusterId: clusterId,
        source: 'reviewer'
      })
      await createSuggestion({
        serviceRunId: runId,
        diarizationRunId,
        speakerClusterId: clusterId,
        suggestedPersonId: person.id,
        origin: 'manual_hint'
      })
      const consent = await grantVoiceEnrollmentConsent({
        personId: person.id,
        purpose: 'speaker.recognition.local',
        profileVersion: 'v1'
      })

      await discardRun(runId)

      const db = getDb()
      expect(
        db
          .select()
          .from(serviceParticipants)
          .where(eq(serviceParticipants.serviceRunId, runId))
          .all()
      ).toHaveLength(0)
      expect(
        db.select().from(speakerAssignments).where(eq(speakerAssignments.serviceRunId, runId)).all()
      ).toHaveLength(0)
      expect(
        db.select().from(speakerSuggestions).where(eq(speakerSuggestions.serviceRunId, runId)).all()
      ).toHaveLength(0)
      // Person + consent survive.
      expect(db.select().from(persons).where(eq(persons.id, person.id)).get()).toBeDefined()
      expect(
        db
          .select()
          .from(voiceEnrollmentConsents)
          .where(eq(voiceEnrollmentConsents.id, consent.id))
          .get()
      ).toBeDefined()
    })

    it('purgeSpeakerIdentityForRun records PARTICIPANT-scoped generations and removes rows', async () => {
      const { runId, diarizationRunId, clusterId } = await seedRunWithDiarization()
      const person = await createPerson({ displayName: 'Alive2' })
      const participant = await createServiceParticipant({
        serviceRunId: runId,
        kind: 'PERSON_LINKED',
        personId: person.id,
        displayLabel: 'PP'
      })
      await appendAssignment({
        serviceRunId: runId,
        diarizationRunId,
        serviceParticipantId: participant.id,
        scope: 'CLUSTER',
        speakerClusterId: clusterId,
        source: 'reviewer'
      })
      await createSuggestion({
        serviceRunId: runId,
        diarizationRunId,
        speakerClusterId: clusterId,
        suggestedPersonId: person.id,
        origin: 'manual_hint'
      })
      const result = await purgeSpeakerIdentityForRun(runId)
      expect(result.participantsDeleted).toBe(1)
      expect(result.assignmentsDeleted).toBeGreaterThanOrEqual(1)
      expect(result.suggestionsDeleted).toBeGreaterThanOrEqual(1)
      expect(result.generationsRecorded).toBe(1)
      const generation = await currentDeletionGeneration('PARTICIPANT', participant.id)
      expect(generation).toBe(1)
    })

    it('serviceUnderstandingPurge removes identity rows and records generations', async () => {
      const { runId, diarizationRunId, clusterId } = await seedRunWithDiarization()
      const person = await createPerson({ displayName: 'Alive3' })
      const participant = await createServiceParticipant({
        serviceRunId: runId,
        kind: 'PERSON_LINKED',
        personId: person.id,
        displayLabel: 'GG'
      })
      await appendAssignment({
        serviceRunId: runId,
        diarizationRunId,
        serviceParticipantId: participant.id,
        scope: 'CLUSTER',
        speakerClusterId: clusterId,
        source: 'reviewer'
      })
      await createSuggestion({
        serviceRunId: runId,
        diarizationRunId,
        speakerClusterId: clusterId,
        suggestedPersonId: person.id,
        origin: 'manual_hint'
      })

      // Note: identity purge runs AFTER diarization purge (per requirements),
      // so assignments/suggestions FK-cascade off the diarization delete
      // before identity purge counts them. Participants are FK'd to
      // service_runs (cascade), which is NOT deleted here — so identity
      // purge still owns their removal.
      const result = await purgeServiceUnderstandingForRun(runId)
      expect(result.identityParticipantsDeleted).toBe(1)
      expect(result.identityGenerationsRecorded).toBe(1)

      // Post-purge, everything identity-scoped to the run is gone regardless
      // of which cascade removed it.
      expect(await listParticipantsForRun(runId)).toHaveLength(0)
      expect(await listAssignmentsForRun(runId)).toHaveLength(0)
      expect(await listSuggestionsForRun(runId)).toHaveLength(0)
      // Person + consent survive because they belong to the local directory.
      const db = getDb()
      expect(db.select().from(persons).where(eq(persons.id, person.id)).get()).toBeDefined()
    })
  })
})
