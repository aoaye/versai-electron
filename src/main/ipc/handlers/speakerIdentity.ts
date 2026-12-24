/**
 * Reviewed speaker identity IPC handlers (VRS-278).
 *
 * Operator-gated, Zod-validated bridge over VRS-277's
 * `speakerIdentityRepository`. Handlers never mutate transcript prose, Live
 * state, or the anonymous diarization tables — identity always lives on the
 * `speaker_assignments` / `service_participants` / `persons` triple.
 *
 * Mirrors `speakerDiarization.ts` for the unauthorized-sender pattern and
 * `wrapHandler` argument validation.
 */

import { updateSpeakerMemoryPerson } from '../../speakerMemory/speakerMemoryHost'
import {
  directoryChangeSchema,
  type DirectoryChange
} from '../../../shared/speakerIdentity/directory'
import { mappingsForRecording } from '../../../shared/serviceClockMapping'
import { isOperatorFrame } from '../../productionSessions'
import { personDisplayNameSchema } from '../../../shared/speakerIdentity'
import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { wrapHandler } from '../wrapHandler'
import { getMainWindow } from '../../windowManager'
import {
  reviewClusterIdentity,
  changeDirectoryPerson,
  acceptSuggestion,
  appendAssignment,
  correctAssignment,
  createPerson,
  createServiceParticipant,
  grantVoiceEnrollmentConsent,
  hardDeletePerson,
  linkParticipantToPerson,
  listAssignmentsForRun,
  listConsentsForPerson,
  listParticipantsForRun,
  listPersons,
  listSuggestionsForRun,
  rejectSuggestion,
  revokeVoiceEnrollmentConsent,
  tombstonePerson,
  updatePerson
} from '../../../db/repositories/speakerIdentityRepository'
import {
  findFinalizedRecordingForRun,
  getCurrentDiarizationRun,
  getDiarizationSummary,
  getRecordingPlaybackUri,
  listDiarizationClusters,
  listDiarizationTurns
} from '../../speakerDiarization/speakerDiarizationHost'
import * as clockMappingRepository from '../../../db/repositories/clockMappingRepository'
import type { VersaiSpeakerReviewBundle } from '../../../shared/ipc/versaiApi'

const REVIEW_BUNDLE_PERSON_LIMIT = 500

function isOperatorSender(event: IpcMainInvokeEvent): boolean {
  return isOperatorFrame(event, getMainWindow())
}

const id = z.string().min(1).max(128)
const label = z.string().trim().pipe(personDisplayNameSchema)
const reviewClusterSchema = z.tuple([
  z
    .object({
      serviceRunId: id,
      diarizationRunId: id,
      clusterId: id,
      expectedAssignmentId: id.nullable(),
      expectedPersonId: id.nullable(),
      change: z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('name'), displayLabel: label }).strict(),
        z.object({ kind: z.literal('link'), personId: id }).strict(),
        z.object({ kind: z.literal('create'), displayName: label }).strict(),
        z.object({ kind: z.literal('unlink') }).strict()
      ])
    })
    .strict()
])

function unauthorized(): { success: false; error: { message: string } } {
  return { success: false, error: { message: 'Unauthorized' } }
}

// -------------------- Schemas --------------------

const runIdSchema = z.tuple([z.string().min(1)])

const listPersonsSchema = z.tuple([
  z
    .object({
      includeTombstoned: z.boolean().optional(),
      includeDeleted: z.boolean().optional()
    })
    .strict()
    .optional()
])

const createPersonSchema = z.tuple([
  z
    .object({
      displayName: z.string().min(1),
      role: z.string().optional(),
      pronounsHint: z.string().max(64).nullable().optional(),
      notes: z.string().max(500).nullable().optional()
    })
    .strict()
])

const updatePersonSchema = z.tuple([
  z.string().min(1),
  z
    .object({
      displayName: z.string().min(1).optional(),
      role: z.string().optional(),
      pronounsHint: z.string().max(64).nullable().optional(),
      notes: z.string().max(500).nullable().optional()
    })
    .strict()
])

const tombstonePersonSchema = z.tuple([z.string().min(1), z.string().min(1).optional()])
const hardDeletePersonSchema = z.tuple([z.string().min(1)])

const createParticipantSchema = z.tuple([
  z
    .object({
      serviceRunId: z.string().min(1),
      kind: z.enum(['ANONYMOUS', 'PERSON_LINKED']),
      personId: z.string().min(1).nullable().optional(),
      displayLabel: z.string().min(1).max(120)
    })
    .strict()
])

const linkParticipantSchema = z.tuple([z.string().min(1), z.string().min(1).nullable()])

const appendAssignmentSchema = z.tuple([
  z
    .object({
      serviceRunId: z.string().min(1),
      diarizationRunId: z.string().min(1),
      serviceParticipantId: z.string().min(1),
      scope: z.enum(['CLUSTER', 'TURN']),
      speakerClusterId: z.string().min(1).nullable().optional(),
      speakerTurnId: z.string().min(1).nullable().optional(),
      reviewerNoteExcerpt: z.string().max(200).nullable().optional()
    })
    .strict()
])

const correctAssignmentSchema = z.tuple([
  z
    .object({
      supersedesAssignmentId: z.string().min(1),
      serviceParticipantId: z.string().min(1).optional(),
      reviewerNoteExcerpt: z.string().max(200).nullable().optional()
    })
    .strict()
])

const listSuggestionsSchema = z.tuple([
  z.string().min(1),
  z
    .object({
      status: z.enum(['PENDING', 'ACCEPTED', 'REJECTED', 'STALE']).optional()
    })
    .strict()
    .optional()
])

const acceptSuggestionSchema = z.tuple([
  z
    .object({
      suggestionId: z.string().min(1),
      serviceParticipantId: z.string().min(1),
      reviewerNoteExcerpt: z.string().max(200).nullable().optional()
    })
    .strict()
])

const rejectSuggestionSchema = z.tuple([
  z.string().min(1),
  z.enum(['wrong_person', 'ambiguous', 'not_a_person', 'stale', 'other'])
])

const bulkAcceptSuggestionsSchema = z.tuple([
  z
    .object({
      entries: z
        .array(
          z
            .object({
              suggestionId: z.string().min(1),
              serviceParticipantId: z.string().min(1),
              reviewerNoteExcerpt: z.string().max(200).nullable().optional()
            })
            .strict()
        )
        .min(1)
    })
    .strict()
])

const grantConsentSchema = z.tuple([
  z
    .object({
      personId: z.string().min(1),
      purpose: z.literal('speaker.recognition.local'),
      profileVersion: z.string().min(1),
      expiresAt: z.string().min(1).nullable().optional()
    })
    .strict()
])

const revokeConsentSchema = z.tuple([z.string().min(1)])

// -------------------- Aggregate loader --------------------

async function loadReviewBundle(serviceRunId: string): Promise<VersaiSpeakerReviewBundle | null> {
  const diarizationRun = await getCurrentDiarizationRun(serviceRunId)
  const diarizationSummary = diarizationRun ? await getDiarizationSummary(serviceRunId) : null
  const clusters = diarizationRun ? await listDiarizationClusters(diarizationRun.id) : []
  const turns = diarizationRun ? await listDiarizationTurns(diarizationRun.id) : []
  const participants = await listParticipantsForRun(serviceRunId)
  const assignments = await listAssignmentsForRun(serviceRunId)
  const suggestions = await listSuggestionsForRun(serviceRunId)
  const allPersons = await listPersons({ includeTombstoned: true })
  const persons = allPersons.slice(0, REVIEW_BUNDLE_PERSON_LIMIT)
  const playbackUri = getRecordingPlaybackUri(serviceRunId)
  const recording = findFinalizedRecordingForRun(serviceRunId)
  const clockMappingSegments = await clockMappingRepository.listByRun(serviceRunId)
  return {
    diarizationRun,
    diarizationSummary,
    clusters,
    turns,
    participants,
    assignments,
    suggestions,
    persons,
    playbackUri,
    recordingOriginUs: recording?.serviceTimeOriginUs ?? null,
    recordingSampleRate: recording?.sampleRate ?? null,
    clockMappingSegments: recording
      ? mappingsForRecording(clockMappingSegments, recording)
      : clockMappingSegments
  }
}

// -------------------- Registration --------------------

export function registerSpeakerIdentityHandlers(): void {
  ipcMain.handle('speakerIdentity:changeDirectoryPerson', (event, ...raw) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(
      async (input: DirectoryChange) => {
        const result = await changeDirectoryPerson(input)
        updateSpeakerMemoryPerson(result.id, result.status === 'ACTIVE' ? result.displayName : null)
        return result
      },
      z.tuple([directoryChangeSchema])
    )(event, ...raw)
  })
  ipcMain.handle('speakerIdentity:reviewClusterIdentity', (event, ...raw) => {
    if (!isOperatorSender(event)) return unauthorized()
    return wrapHandler(reviewClusterIdentity, reviewClusterSchema)(event, ...raw)
  })
  ipcMain.handle(
    'speakerIdentity:getReviewBundle',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => loadReviewBundle(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerIdentity:listPersons',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (options?: { includeTombstoned?: boolean; includeDeleted?: boolean }) =>
          listPersons(options),
        listPersonsSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerIdentity:createPerson',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (input: {
          displayName: string
          role?: string
          pronounsHint?: string | null
          notes?: string | null
        }) =>
          createPerson({
            displayName: input.displayName,
            role: input.role as never,
            pronounsHint: input.pronounsHint ?? null,
            notes: input.notes ?? null
          }),
        createPersonSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerIdentity:updatePerson',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (
          id: string,
          input: {
            displayName?: string
            role?: string
            pronounsHint?: string | null
            notes?: string | null
          }
        ) =>
          updatePerson(id, {
            displayName: input.displayName,
            role: input.role as never,
            pronounsHint: input.pronounsHint ?? undefined,
            notes: input.notes ?? undefined
          }),
        updatePersonSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerIdentity:tombstonePerson',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (id: string, reason?: string) => tombstonePerson(id, reason as never),
        tombstonePersonSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerIdentity:hardDeletePerson',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(async (id: string) => hardDeletePerson(id), hardDeletePersonSchema)(
        event,
        ...raw
      )
    }
  )

  ipcMain.handle(
    'speakerIdentity:listParticipants',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => listParticipantsForRun(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerIdentity:createParticipant',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (input: {
          serviceRunId: string
          kind: 'ANONYMOUS' | 'PERSON_LINKED'
          personId?: string | null
          displayLabel: string
        }) =>
          createServiceParticipant({
            serviceRunId: input.serviceRunId,
            kind: input.kind,
            personId: input.personId ?? null,
            displayLabel: input.displayLabel
          }),
        createParticipantSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerIdentity:linkParticipantToPerson',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (participantId: string, personId: string | null) =>
          linkParticipantToPerson(participantId, personId),
        linkParticipantSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerIdentity:listAssignments',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (serviceRunId: string) => listAssignmentsForRun(serviceRunId),
        runIdSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerIdentity:appendAssignment',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (input: {
          serviceRunId: string
          diarizationRunId: string
          serviceParticipantId: string
          scope: 'CLUSTER' | 'TURN'
          speakerClusterId?: string | null
          speakerTurnId?: string | null
          reviewerNoteExcerpt?: string | null
        }) =>
          appendAssignment({
            serviceRunId: input.serviceRunId,
            diarizationRunId: input.diarizationRunId,
            serviceParticipantId: input.serviceParticipantId,
            scope: input.scope,
            speakerClusterId: input.speakerClusterId ?? null,
            speakerTurnId: input.speakerTurnId ?? null,
            source: 'reviewer',
            reviewerNoteExcerpt: input.reviewerNoteExcerpt ?? null
          }),
        appendAssignmentSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerIdentity:correctAssignment',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (input: {
          supersedesAssignmentId: string
          serviceParticipantId?: string
          reviewerNoteExcerpt?: string | null
        }) => correctAssignment(input),
        correctAssignmentSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerIdentity:listSuggestions',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (
          serviceRunId: string,
          options?: { status?: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'STALE' }
        ) => listSuggestionsForRun(serviceRunId, options),
        listSuggestionsSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerIdentity:acceptSuggestion',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (input: {
          suggestionId: string
          serviceParticipantId: string
          reviewerNoteExcerpt?: string | null
        }) => acceptSuggestion(input),
        acceptSuggestionSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerIdentity:rejectSuggestion',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (
          suggestionId: string,
          reason: 'wrong_person' | 'ambiguous' | 'not_a_person' | 'stale' | 'other'
        ) => rejectSuggestion(suggestionId, reason),
        rejectSuggestionSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerIdentity:bulkAcceptSuggestions',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (input: {
          entries: Array<{
            suggestionId: string
            serviceParticipantId: string
            reviewerNoteExcerpt?: string | null
          }>
        }) => {
          const results: Array<Awaited<ReturnType<typeof acceptSuggestion>>> = []
          for (const entry of input.entries) {
            // Each accept is its own transaction (see repository) — sequential to
            // preserve deterministic error handling if one fails mid-batch.
            const res = await acceptSuggestion(entry)
            results.push(res)
          }
          return results
        },
        bulkAcceptSuggestionsSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerIdentity:listConsents',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (personId: string) => listConsentsForPerson(personId),
        z.tuple([z.string().min(1)])
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerIdentity:grantConsent',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (input: {
          personId: string
          purpose: 'speaker.recognition.local'
          profileVersion: string
          expiresAt?: string | null
        }) =>
          grantVoiceEnrollmentConsent({
            personId: input.personId,
            purpose: input.purpose,
            profileVersion: input.profileVersion,
            expiresAt: input.expiresAt ? new Date(input.expiresAt) : null
          }),
        grantConsentSchema
      )(event, ...raw)
    }
  )

  ipcMain.handle(
    'speakerIdentity:revokeConsent',
    async (event: IpcMainInvokeEvent, ...raw: unknown[]) => {
      if (!isOperatorSender(event)) return unauthorized()
      return wrapHandler(
        async (consentId: string) => revokeVoiceEnrollmentConsent(consentId),
        revokeConsentSchema
      )(event, ...raw)
    }
  )
}

/** Reviewer identity IPC channel manifest (VRS-278). */
export const SPEAKER_IDENTITY_IPC_CHANNELS = [
  'speakerIdentity:reviewClusterIdentity',
  'speakerIdentity:getReviewBundle',
  'speakerIdentity:changeDirectoryPerson',
  'speakerIdentity:listPersons',
  'speakerIdentity:createPerson',
  'speakerIdentity:updatePerson',
  'speakerIdentity:tombstonePerson',
  'speakerIdentity:hardDeletePerson',
  'speakerIdentity:listParticipants',
  'speakerIdentity:createParticipant',
  'speakerIdentity:linkParticipantToPerson',
  'speakerIdentity:listAssignments',
  'speakerIdentity:appendAssignment',
  'speakerIdentity:correctAssignment',
  'speakerIdentity:listSuggestions',
  'speakerIdentity:acceptSuggestion',
  'speakerIdentity:rejectSuggestion',
  'speakerIdentity:bulkAcceptSuggestions',
  'speakerIdentity:listConsents',
  'speakerIdentity:grantConsent',
  'speakerIdentity:revokeConsent'
] as const
