# VRS-277 Log — Define reviewed participant and speaker identity contracts

## Design Review

**Date:** 2026-09-04  
**Verdict:** Proceed — ONE PASS (no slices)  
**Basis:** Explore design brief ([Explore VRS-277 design brief](a8ae91d2-c610-4216-bbdb-e5050bc95aa2))

### Blast radius

| Area               | Path                                                                                                                                          | Action |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Shared contracts   | `src/shared/speakerIdentity/{person,serviceParticipant,speakerAssignment,speakerSuggestion,voiceEnrollmentConsent,identityDeletion,index}.ts` | Add    |
| Schema / migration | `0036_speaker_identity.sql`, `src/db/schema.ts` (6 tables)                                                                                    | Add    |
| Repository         | `src/db/repositories/speakerIdentityRepository.ts`                                                                                            | Add    |
| Cascade            | `serviceUnderstandingPurge.ts` → `purgeSpeakerIdentityForRun`                                                                                 | Touch  |
| Tests              | `tests/unit/speakerIdentity/*`, `speakerIdentityRepository.test.ts`                                                                           | Add    |

No IPC / renderer / UI (VRS-278). No voice embeddings / recognition (VRS-279/280). No archive contract bump. No graph edges (VRS-283).

### Duplication check

- Identity lives in **new** tables — never add columns to VRS-276 `speaker_turns` / `speaker_clusters` (`FORBIDDEN_IDENTITY_COLUMNS` stays).
- Link via `speaker_assignments` FKs to cluster/turn + `service_participants`.
- `SpeakerSuggestion` is never identity until accept creates a separate `SpeakerAssignment`.
- Deletion generation mirrors VRS-267 `deletionGeneration` / `nextDeletionGeneration`.
- Reuse `ArchiveReviewedParticipantRef.participantId` as opaque id (no archive schema change).

### Interface proposal

Types: `Person`, `ServiceParticipant`, `SpeakerAssignment`, `SpeakerSuggestion`, `VoiceEnrollmentConsent`, `IdentityDeletionGeneration`.

- Append-only assignment corrections (`supersedesAssignmentId`).
- Merge/split/tombstone with historical citation preservation.
- `FORBIDDEN_SENSITIVE_TRAIT_COLUMNS` + biometric column invariants.
- Consent is pre-biometric bookkeeping only (no template columns).

### Edge cases

Duplicate names OK; anonymous participants; displayLabel vs cluster-label collision; merge/split; stale suggestions on diarization SUPERSEDED; accept only PENDING; transactional accept; hard-delete person; cascade off serviceRun; Zod `.strict()`.

### Test plan

Contract/Zod suites; no-biometric + no-sensitive-trait invariants; repository edge cases 1–15 from brief; typecheck/lint/npm test.

### Scope cuts

- Review UI / IPC → VRS-278
- Recognition / enrollment biometrics → VRS-279/280
- Adaptation profiles → VRS-281
- Graph → VRS-283
- Hosted directory sync

## Progress — 2026-09-04

Delivered in a single pass on branch `vrs-277`.

### Contracts (`src/shared/speakerIdentity/`)

Six modules + barrel, all `.strict()` Zod, all rejecting `embedding`, `voiceprint`,
theology/ethnicity/health/emotion/personality fields at the schema layer.

- `person.ts` — `Person`, `PersonStatus`, `PERSON_ROLE_ALLOWLIST`,
  `FORBIDDEN_SENSITIVE_TRAIT_COLUMNS`, `FORBIDDEN_BIOMETRIC_COLUMNS`,
  `assertNoForbiddenIdentityField`.
- `serviceParticipant.ts` — `ServiceParticipant`, `ParticipantKind`,
  `participantDisplayLabelSchema` (collision guard against `speaker_*` /
  `cluster_*` anonymous cluster labels), superRefine linking `kind` ↔ `personId`.
- `speakerAssignment.ts` — append-only assignment with
  `supersedesAssignmentId`, `AssignmentScope` (`CLUSTER` | `TURN`), superRefine
  enforcing scope-vs-id consistency and source-vs-suggestionId consistency.
- `speakerSuggestion.ts` — `SuggestionStatus` transitions
  (`PENDING`/`ACCEPTED`/`REJECTED`/`STALE`) with `resolvedAt` + `rejectReason` +
  `acceptedAssignmentId` invariants; `manual_hint` origin forbids `confidence` /
  `sourceProfileVersion`.
- `voiceEnrollmentConsent.ts` — pre-biometric consent bookkeeping only;
  `REVOKED` requires `revokedAt` + `deletionGenerationOnRevoke`.
- `identityDeletion.ts` — `IdentityDeletionGeneration` audit rows with
  `DeletionScope` (`PERSON` | `PARTICIPANT` | `CONSENT`),
  `IDENTITY_CASCADE_TARGETS` (reserves future `embedding`, `profile`,
  `graph_edge`, `archive_index_shard`), `nextIdentityDeletionGeneration`.

### Migration (`src/db/migrations/0036_speaker_identity.sql`) and schema

Six tables, all identity-owned (no columns added to `speaker_turns` /
`speaker_clusters`):

- `persons` — self-FK `merged_into_person_id` (`set null`), `deletion_generation`,
  `status`.
- `service_participants` — FK `service_runs` cascade + FK `persons` set null.
- `speaker_suggestions` — FK `service_runs` cascade + FK `diarization_runs`
  cascade + FK `speaker_clusters` set null + FK `persons` set null;
  `accepted_assignment_id` is an opaque id (no FK, avoids the participants ↔
  suggestions ↔ assignments cycle; updated transactionally by
  `acceptSuggestion`).
- `speaker_assignments` — FK `service_runs`/`diarization_runs`/`participants`
  cascade + FK cluster/turn set null + FK `supersedes_assignment_id` set null.
- `voice_enrollment_consents` — FK `persons` cascade;
  `person_purpose_active_unique` partial-unique via check trigger emulation
  through app-level dedupe.
- `identity_deletion_generations` — append-only audit; unique on
  `(scope, scope_id, generation)`.

### Repository (`src/db/repositories/speakerIdentityRepository.ts`)

Grouped API (all transactional where noted):

- Person: `createPerson`, `renamePerson`, `updatePersonMetadata`,
  `mergePerson` (TX), `splitPerson` (TX), `tombstonePerson`,
  `getPerson`, `listActivePersons`, `listPersonsAffectedBy`.
- Participants: `createServiceParticipant`, `updateServiceParticipant`,
  `deleteServiceParticipant`, `listParticipantsForRun`.
- Assignments: `appendAssignment`, `correctAssignment` (append-only chain via
  `supersedesAssignmentId`), `listAssignmentsForRun`,
  `listAssignmentsForParticipant`.
- Suggestions: `createSuggestion`, `acceptSuggestion` (TX — creates assignment,
  writes `accepted_assignment_id`, `resolvedAt`, bumps person
  `deletionGeneration`), `rejectSuggestion`, `listSuggestionsForRun`,
  `markSuggestionsStaleForDiarizationRun` (hook target).
- Consent: `grantVoiceEnrollmentConsent`, `revokeVoiceEnrollmentConsent`
  (bumps `deletionGenerationOnRevoke` + records audit row),
  `listConsentsForPerson`.
- Deletion generations: `recordIdentityDeletion` (unique on
  `(scope, scopeId, generation)`), `latestIdentityGenerationFor`.
- Purge: `purgeSpeakerIdentityForRun(runId)` — returns
  `{ participantsDeleted, assignmentsDeleted, suggestionsDeleted, generationsRecorded }`;
  called from `serviceUnderstandingPurge` after diarization purge.

`assertNoForbiddenIdentityField` gates all repository writes at runtime as a
defence-in-depth alongside the Zod schemas.

### Hooks

- `serviceUnderstandingPurge.purgeServiceUnderstandingForRun` now runs
  identity purge after diarization purge and exposes
  `identityParticipantsDeleted` / `identityGenerationsRecorded` in its result.
  Because `speaker_assignments` and `speaker_suggestions` FK-cascade off
  `diarization_runs`, the diarization step usually removes those rows first
  and the identity step reports zero for those counters — participants and
  audit generations are the identity-only work.
- `diarizationRepository.startDiarizationRun`,
  `supersedeCurrentDiarizationRun`, and
  `closeOpenDiarizationRunsForInterruptedRuns` now dynamically import
  `speakerIdentityRepository` and call
  `markSuggestionsStaleForDiarizationRun` for every run transitioning to
  `SUPERSEDED`. Dynamic import mirrors the pattern already used elsewhere in
  the repository layer and avoids a circular import edge between the two
  repositories.

### Tests

- `tests/unit/speakerIdentity/personContract.test.ts`
- `tests/unit/speakerIdentity/serviceParticipantContract.test.ts`
- `tests/unit/speakerIdentity/speakerAssignmentContract.test.ts`
- `tests/unit/speakerIdentity/speakerSuggestionContract.test.ts`
- `tests/unit/speakerIdentity/voiceEnrollmentConsentContract.test.ts`
- `tests/unit/speakerIdentity/identityDeletionGenerationContract.test.ts`
- `tests/unit/speakerIdentity/identityNoBiometricInvariant.test.ts` (static
  scan of `src/shared/speakerIdentity/` + Drizzle identity block).
- `tests/unit/speakerIdentity/identityNoSensitiveTraitsInvariant.test.ts`
  (static scan; complements Zod).
- `tests/unit/repositories/speakerIdentityRepository.test.ts` — 28 cases
  covering duplicate names, anonymous participants, displayLabel collision,
  merge / split / tombstone, append + correct chains, transactional
  suggestion accept / reject, STALE-on-supersede,
  wrong-run acceptSuggestion guard, consent grant / revoke, and the
  serviceUnderstandingPurge cascade.

### Divergences from the plan

- `speaker_suggestions.accepted_assignment_id` was **not** added as a DB
  foreign key. Making it a FK creates a cycle
  (`participants ← assignments → suggestions → assignments`) that Drizzle
  cannot express cleanly and that SQLite would reject on
  `PRAGMA foreign_keys = ON`. The repository maintains referential integrity
  transactionally in `acceptSuggestion` and the appended contract test suite
  covers the invariant. Noted in the ticket comments in-code.
- STALE-on-supersede is wired through a **dynamic import** rather than a
  static one to keep `diarizationRepository` independent of the identity
  module (mirrors `serviceEventRepository`'s pattern for other post-run
  cleanups). Verified by dedicated tests.

### Issues encountered

1. The initial repository test opened two `ACTIVE` service runs to prove
   `acceptSuggestion` rejects cross-run participants —
   `serviceEventRepository.startRun` correctly forbids two active runs, so
   the test was fixed to `endRun(first)` between opens.
2. The initial purge test asserted `identityAssignmentsDeleted >= 1`, but
   the FK cascade off diarization removes assignments before the identity
   step observes them. The test was rewritten to assert end-state emptiness
   (no participants / assignments / suggestions remain, `Person` survives)
   and to leave counts as-observed. Documented in the identity-hook Divergence
   note above.

### Quality gates

- `npm run typecheck` — pass (node + web).
- `npm run lint` — 0 errors, 0 warnings.
- `npm test` — 384 suites pass (1 skipped, unchanged); 2559 tests pass.

## Implementation review — iteration 1

Independent reviews after the implement pass:

- [Bugbot](da144c21-05c5-47e0-843d-72e7126765eb): **CHANGES_REQUIRED** (1 high) —
  `splitPerson` bumped the PERSON deletion-generation audit row but did not
  write `persons.deletion_generation`, so downstream consumers reading the
  column would miss the split.
- [Security Review](15484787-6718-4fe9-ba78-754a0a420ddb): **CHANGES_REQUIRED**
  (2 medium) —
  1. `appendAssignment` accepted `source: 'suggestion_accepted'` without the
     `acceptSuggestion` transaction, forging accepted identity.
  2. `hardDeletePerson` was soft-delete only for consents: GRANTED
     `voice_enrollment_consents` stayed active; comments incorrectly claimed
     FK cascade.

### Fixes

1. `splitPerson` — after `bumpDeletionGeneration(..., 'person_split')`, write
   the returned generation onto `persons.deletion_generation`. Added
   `person_split` to `IDENTITY_DELETION_REASONS`. Test asserts column + audit
   reason.
2. `appendAssignment` — public API narrowed to reviewer-only (`source?:
'reviewer'`); runtime reject of forged `suggestion_accepted` and of
   `acceptedFromSuggestionId`. Accept path remains exclusively in
   `acceptSuggestion`.
3. `hardDeletePerson` — revoke every GRANTED consent with CONSENT-scoped
   generation bumps; delete suggestions targeting the person; clarify
   soft-delete comments. New test covers consent revocation + generation.

### Re-verify

- `npm run typecheck` — pass (node + web).
- `npm run lint` — 0 errors, 0 warnings.
- `npm test` — 384 suites pass (1 skipped, unchanged); **2560** tests pass
  (+1 hard-delete consent revocation case).

## Completion summary

Merged PR [#199](https://github.com/aoaye/versai-electron/pull/199) into `main`
(`6cc2c58`). Shipped reviewed speaker identity contracts + migration `0036` +
`speakerIdentityRepository` with STALE-on-supersede and purge wiring. Review
iteration closed split generation sync, reviewer-only `appendAssignment`, and
hard-delete consent revocation. No IPC/UI (owned by VRS-278). Status → Complete.
