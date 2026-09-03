# VRS-225 Log — Draft reviewed hierarchical service notes

## Design Review

**Date:** 2026-09-03  
**Verdict:** Proceed — ONE PASS (no slices)

### Blast radius

| Area                             | Files / modules                                                                                                              |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Shared contracts                 | `src/shared/serviceUnderstanding/notes/*` (types, policy, packs, draft, validate, regenerator, export)                       |
| Structured generation            | `note-chunk-draft`, `note-sermon-consolidate`, `note-service-organize` tasks + registry / inputParser / deterministicRuntime |
| Persistence                      | Migration `0032_service_notes.sql`, Drizzle schema, `serviceNotesRepository`                                                 |
| Host                             | `serviceNotesHost` scheduled after facts flush on `endRun`                                                                   |
| IPC                              | `serviceNotes:*` handlers, preload, `VersaiServiceNotesApi`                                                                  |
| Callers of facts/topics/timeline | Read-only: load current timeline, topics, facts, tip segments                                                                |

### Duplication check

- Pack windowing reuses spoken-teaching phase allowlist (`SERMON`/`MINISTRY`) from topic/facts policy — not reimplemented as a new phase set.
- Deterministic draft is the production path (mirrors VRS-224 `structuredExtractionEnabled: false`).
- SG tasks registered for optional path; validators enforce citation / factual-list / quote conservation without inventing a second notes model.

### Interface proposal

- `ServiceNoteDocument` with `NoteSection` levels `CHUNK` \| `SERMON` \| `SERVICE`
- Blocks: `claim` \| `factual_list` \| `exact_quote` \| `manual_locked` \| `uncertainty`
- Version status: `DRAFT` \| `ACCEPTED` \| `SUPERSEDED` (at most one non-superseded)
- Review ops: `accept` \| `edit_claim` \| `mark_unsupported` \| `lock_manual` \| `unlock_manual` \| `revert_section`
- Exports: local Markdown/JSON strings only

### Edge cases / failure modes

- Missing model / cancel / validation failure / abort → no write; prior versions untouched
- Invented scripture/song lists → reject
- Quote text ≠ fact `quoteText` → reject
- Stale/missing evidence citations → reject
- Regeneration preserves `manual_locked` blocks
- Empty packs → empty DRAFT document still valid

### Test plan

- Unit: packs, draft, validate, regenerator, export
- SG validators for three note tasks
- Repository: persist DRAFT, accept, failure leaves prior, regenerate
- IPC auth + happy path
- liveMutationInvariant

### Scope cuts (intentional)

- No publish/email/upload
- No Live/Preview control
- No cross-service synthesis
- Structured notes default OFF (deterministic always available)

## Progress

- Design review recorded; ticket → In progress; implementation in one pass.
- Shared notes module (types/policy/packs/draft/validate/regenerator/export) + three SG tasks registered.
- Migration `0032_service_notes` + Drizzle schema for versions/overrides/conflicts.
- `serviceNotesRepository`: DRAFT persist, accept, review overrides, regenerate (preserves locked manuals), revert, export; abort/validation leaves prior untouched; tip-segment filter.
- `serviceNotesHost`: schedules after facts flush on `endRun`; AbortController; retention-gated analysis_runs; swallow errors; `liveProvisionalEnabled=false`; deterministic draft (structured notes OFF).
- IPC `serviceNotes:*` + preload + `VersaiServiceNotesApi`; operator auth mirrors facts.
- Tests: packs/draft/validate/regenerator/export, SG validators, repository, IPC, liveMutationInvariant — all pass.
- Quality gates: `npm run typecheck` 0 errors; `npm run lint` 0 warnings; `npm test` 338 suites / 2207 tests passed.
- Ticket acceptance checkboxes updated; status → **In review**.
- Shared notes module, SG tasks (default OFF), migration `0032`, repository, host, IPC, tests landed.
- Quality gates: typecheck clean; lint clean; VRS-225 suites green. Full `npm test` green aside from one unrelated DisplayTemplateEditor timeout flake (re-run passed).
- Ticket status → In review; AC checked.

## Implementation review (iteration 1)

**Bugbot** — CHANGES_REQUIRED → fixed:

1. Regenerator early-returned when section ids changed after pack reindex, dropping `manual_locked` blocks — match by id/packId/overlapping window/level before merging manuals.
2. Prior-only section append after reindex duplicated CHUNK/SERMON/SERVICE — rebuilt draft is now the authoritative hierarchy; unmatched priors are dropped.
3. `revert_section` override was accepted but not applied — repository now restores the target section from `payload.fromVersion` (default: previous version).

**Security review** — PASS (no medium+ findings). IPC operator-gated; exports in-memory only; no Live/publish/email.

## Completion summary

Merged via [PR #181](https://github.com/aoaye/versai-electron/pull/181) (`a4d396e`). Shipped hierarchical DRAFT notes from bounded packs, citation/quote validation, locked-manual regeneration, local Markdown/JSON export, post-facts host + `serviceNotes:*` IPC, and optional SG tasks default OFF. Bugbot regenerator/`revert_section` fixes included before merge. No publish/email/Live control.

## Implementation notes

- Deterministic path is production (`structuredNotesEnabled: false`).
- Version statuses: `DRAFT` | `ACCEPTED` | `SUPERSEDED` (at most one non-superseded).
- Notes schedule after facts flush on `endRun`, before retention prune.
- No publish/email/upload; no Live/Preview control; no cross-service synthesis.
