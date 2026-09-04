# VRS-269 Log — Build the incremental local archive ingestion and lifecycle pipeline

## Design Review

**Date:** 2026-09-04  
**Verdict:** Proceed — ONE PASS (no slices)

### Blast radius

| Area         | Files / modules                                                                       |
| ------------ | ------------------------------------------------------------------------------------- |
| Migration    | `0033_service_archive.sql` + journal/schema                                           |
| Shared       | Chunk types; job/generation status enums (extend `serviceArchive/` if needed)         |
| Repository   | `src/db/repositories/serviceArchiveRepository.ts` (+ chunker helper)                  |
| Host / queue | `src/main/serviceArchive/` — bounded job drain, yield to live, checkpoint/resume      |
| IPC          | Minimal `serviceArchive:*` enqueue/status/cancel/reconcile (operator-gated)           |
| Purge hooks  | Wire delete/prune paths to bump `deletionGeneration` + cascade searchable derivatives |
| Tests        | Repository, jobs, purge cascade, live yield, activation atomicity                     |

### Duplication check

- Reuse VRS-267 `ArchivedService` / cascade / deletionGeneration; VRS-268 FTS + exact matrix profile (no sqlite-vec/ANN).
- Mirror scripture index activation (`commitReady`/`activate`) for atomic generations.
- New archive chunker (not scripture chunkGenerator).
- No ranking UI (VRS-270/271).

### Interface proposal

- Tables: `archived_services`, `archive_index_generations`, `archive_chunks` (+ FTS), `archive_ingest_jobs`
- Jobs keyed by `(serviceRunId, sourceKey, deletionGeneration)` — idempotent
- Profiles: always FTS; exact matrix only if ≤ exactMatrixMaxRows and surface = archive_workspace/main
- Activate generation atomically; prior usable until replacement succeeds
- Delete/retention: execute `cascadeTargetsForDelete()` including `search_indexes` before complete

### Edge cases

- Partial failure / low disk → no partial active generation
- Cancel / crash / restart → resume from checkpoint
- Live ASR/output preempts archive jobs
- Model/profile upgrade keeps prior active until new ready

### Test plan

- Incremental correction invalidates only affected derivatives
- Activation atomicity; cancel/restart idempotency
- Retention delete clears FTS/chunks before complete
- Live yield under busy flag
- typecheck / lint / npm test

### Scope cuts

- Query ranking / ArchiveSearchService (VRS-270)
- Archive UI (VRS-271)
- Knowledge graph (VRS-284)
- Remote sync

## Progress

- Design review recorded; ticket → In progress; implementation in one pass.
- Shipped: migration `0033_service_archive` (archived_services, archive_index_generations, archive_chunks, archive_chunks_fts, archive_ingest_jobs); deterministic chunker; `serviceArchiveRepository` with incremental upsert + atomic activate; bounded host with live yield / low-disk fail-closed / cancel-resume; operator IPC `serviceArchive:*`; purge hooks cascade `search_indexes` before complete.
- Gates: typecheck pass; lint 0 warnings; npm test 349 passed (1 skipped). Prior lyric latency flake unrelated and green on retry.
- Ticket → In review; ACs checked.

## Implementation review fixes (pre-PR)

Addressed Bugbot + security findings before opening the PR:

1. **Document loader** — `loadArchiveDocumentsForSource` reads Epic 38 transcript/topics/facts/notes/plans/timelines; wired via `installArchiveIngestRuntime` from IPC registration (no longer default empty stub in production).
2. **Live yield** — provider peeks ACTIVE `service_runs`, transcription `running|loading`, and open audience/stage/stream windows.
3. **Disk guard** — measures free space on Electron `userData` volume (DB path), not `~/.config`.
4. **discardRun FTS** — calls `cascadeArchiveSearchIndexesForRun` before deleting the run so `archive_chunks_fts` orphans are cleared (FK cascade does not cover FTS).

## Completion summary

**PR:** https://github.com/aoaye/versai-electron/pull/186 (merged)

Shipped the local archive ingest/lifecycle pipeline end-to-end: versioned index generations with atomic activation, deterministic chunking for Epic 38 sources, FTS + bounded exact-matrix vectors under the VRS-268 profile, idempotent jobs with live yield / low-disk fail-closed, operator IPC, and delete cascades that clear searchable derivatives (including FTS) before completion. Pre-PR fixes wired the production document loader, live-workload provider, userData disk volume, and `discardRun` FTS cascade.

No ArchiveSearchService or Archive UI in this ticket (VRS-270 / VRS-271).
