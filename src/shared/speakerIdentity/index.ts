/**
 * Reviewed identity contracts (VRS-277).
 *
 * Local `Person` / `ServiceParticipant` / `SpeakerAssignment` /
 * `SpeakerSuggestion` / `VoiceEnrollmentConsent` /
 * `IdentityDeletionGeneration` — the reviewed identity layer sitting on top
 * of VRS-276 anonymous diarization. Identity **must never** live on
 * `speaker_turns` / `speaker_clusters` (VRS-276
 * `FORBIDDEN_IDENTITY_COLUMNS`); it lives here and is linked back to
 * anonymous evidence by `SpeakerAssignment`.
 *
 * See `docs/tickets/vrs-277.md` for scope, cascade, and out-of-scope.
 */
export {
  FORBIDDEN_BIOMETRIC_COLUMNS,
  FORBIDDEN_SENSITIVE_TRAIT_COLUMNS,
  PERSON_ROLE_ALLOWLIST,
  PERSON_STATUSES,
  PERSON_TOMBSTONE_REASONS,
  assertNoForbiddenIdentityField,
  personDisplayNameSchema,
  personRoleSchema,
  personSchema,
  personStatusSchema,
  type ForbiddenBiometricColumn,
  type ForbiddenSensitiveTraitColumn,
  type Person,
  type PersonRole,
  type PersonStatus,
  type PersonTombstoneReason
} from './person'

export {
  PARTICIPANT_KINDS,
  assertParticipantDisplayLabel,
  participantDisplayLabelSchema,
  participantKindSchema,
  serviceParticipantSchema,
  type ParticipantKind,
  type ServiceParticipant
} from './serviceParticipant'

export {
  ASSIGNMENT_SCOPES,
  ASSIGNMENT_SOURCES,
  assignmentScopeSchema,
  assignmentSourceSchema,
  speakerAssignmentSchema,
  type AssignmentScope,
  type AssignmentSource,
  type SpeakerAssignment
} from './speakerAssignment'

export {
  SUGGESTION_ORIGINS,
  SUGGESTION_REJECT_REASONS,
  SUGGESTION_STATUSES,
  speakerSuggestionSchema,
  suggestionOriginSchema,
  suggestionRejectReasonSchema,
  suggestionStatusSchema,
  type SpeakerSuggestion,
  type SuggestionOrigin,
  type SuggestionRejectReason,
  type SuggestionStatus
} from './speakerSuggestion'

export {
  CONSENT_STATUSES,
  ENROLLMENT_PURPOSES,
  consentStatusSchema,
  enrollmentPurposeSchema,
  voiceEnrollmentConsentSchema,
  type ConsentStatus,
  type EnrollmentPurpose,
  type VoiceEnrollmentConsent
} from './voiceEnrollmentConsent'

export {
  DELETION_SCOPES,
  IDENTITY_CASCADE_TARGETS,
  IDENTITY_DELETION_REASONS,
  deletionScopeSchema,
  identityCascadeTargetSchema,
  identityCascadeTargets,
  identityDeletionGenerationSchema,
  identityDeletionReasonSchema,
  nextIdentityDeletionGeneration,
  type DeletionScope,
  type IdentityCascadeTarget,
  type IdentityDeletionGeneration,
  type IdentityDeletionReason
} from './identityDeletion'

export {
  resolveAssignmentChain,
  resolveClusterAssignment,
  resolveCurrentAssignments,
  resolveTurnAssignment,
  resolveTurnEffectiveAssignment
} from './currentAssignments'

export interface ReviewClusterIdentityInput {
  serviceRunId: string
  diarizationRunId: string
  clusterId: string
  expectedAssignmentId: string | null
  expectedPersonId: string | null
  change:
    | { kind: 'name'; displayLabel: string }
    | { kind: 'link'; personId: string }
    | { kind: 'create'; displayName: string }
    | { kind: 'unlink' }
}
