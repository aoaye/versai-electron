# VRS-267 Log — Define the local service archive, evidence, and retention contracts

## Design Review

**Date:** 2026-09-03  
**Verdict:** Proceed — ONE PASS (no slices)

### Blast radius

| Area             | Files / modules                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------- |
| Shared contracts | `src/shared/serviceArchive/` — types, Zod schemas, policy/transitions, index              |
| Tests            | `tests/unit/serviceArchive/*` — schemas, transitions, deletion-generation, forward-compat |
| Docs             | Ticket/log/master; optional short pointer in architecture §7.1 (only if needed)           |
| Callers          | None yet — VRS-269+ consume these contracts                                               |

### Duplication check

- Reuse `serviceRunId` as SoT identity; do not invent a second service id.
- Reuse `TranscriptRetentionMode`, `ServiceEventDataLevel` / review record kinds, analysis provenance field shapes from Epic 38.
- Seed cascade targets from `serviceUnderstandingPurge.ts` + typed stubs for indexes/graphs/caches/media/answers.
- No DB tables, IPC, search, or UI in this ticket (VRS-268–271).

### Interface proposal

- `ARCHIVE_CONTRACT_VERSION` / schema version consts
- `ArchivedService` — run identity, lifecycle (`DRAFT`/`FINALIZED`/`REOPENED`/`TOMBSTONED`/`DELETED`), retention, visibility, deletionGeneration, evidence refs, provenance
- `ArchiveEvidenceRef` — typed refs to Epic 38 ids (segments, events, timeline/topic/fact/note versions, analysis runs) without copying model prose into factual fields
- `ArchiveRetentionPolicy` — maps SESSION_ONLY / SAVE_LOCAL / OFF + tombstone rules
- `ArchiveVisibility` — privacy class + what may be exported/indexed
- Policy helpers: `archive` / `finalize` / `reopen` / `delete` / `tombstone` transitions; `nextDeletionGeneration`; `cascadeTargetsForDelete` (deterministic enum list)
- Honesty: `reportsAppLevelEncryption: false` (device/DB encryption only as reported, not claimed)

### Edge cases

- Unknown future fields → forward-compat parse (strip/passthrough per Zod pattern used elsewhere)
- Delete increments deletionGeneration and lists complete cascade targets even when stores empty
- Local-only: no account/network required in contract
- Speaker id is optional reviewed reference stub, not free text

### Test plan

- Schema round-trip + reject invalid
- Lifecycle transitions illegal paths rejected
- Deletion-generation monotonicity + cascade completeness
- Forward-compat unknown keys
- typecheck / lint / npm test

### Scope cuts

- No search index / FTS / vectors (VRS-268–270)
- No archive repository / jobs (VRS-269)
- No Archive workspace UI (VRS-271)
- No speaker recognition (Epic 45)
- No cloud sync

## Progress

- Design review recorded; ticket → In progress; implementation in one pass.
- 2026-09-03 — Implemented `src/shared/serviceArchive/` (types, Zod schemas, policy transitions, index) and
  `tests/unit/serviceArchive/contracts.test.ts`.
  - SoT identity = `serviceRunId`; `ARCHIVE_CONTRACT_VERSION = 1`.
  - Retention maps from `TranscriptRetentionMode` (no fork); evidence refs are Epic 38 ids only (no prose).
  - Cascade enum seeds VRS-226 purge roots + stubs for indexes/graphs/caches/media/answers.
  - Encryption honesty: `reportsAppLevelEncryption: false` always.
  - Gates: typecheck, lint (0 warnings), npm test (2247 passed).
  - Ticket → In review; ACs checked. Remaining work owned by VRS-268+ (index/repo/UI/search).

## Implementation review (iteration 1)

**Bugbot** — PASS (no findings).

**Security review** — PASS (no medium+ findings). Encryption honesty and local-first literals enforced; evidence refs reject prose smuggling; cascade enum complete for contract scope. VRS-269+ should re-derive retention on ingest and execute deletes via `cascadeTargetsForDelete()`.

## Completion summary

Merged via [PR #184](https://github.com/aoaye/versai-electron/pull/184) (`ec2019b`). Shipped versioned `ArchivedService` contracts (`ARCHIVE_CONTRACT_VERSION = 1`) with Zod, lifecycle/retention/cascade policy, and unit tests. No DB/IPC/search/UI — those remain VRS-268+.
