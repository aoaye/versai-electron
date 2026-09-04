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
