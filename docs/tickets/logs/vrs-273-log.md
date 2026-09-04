# VRS-273 Log — Recover, migrate, reindex, and delete local archives safely

## Design Review

**Date:** 2026-09-04  
**Verdict:** Proceed — ONE PASS (no slices)

### Blast radius

| Area      | Files / modules                                                                                    |
| --------- | -------------------------------------------------------------------------------------------------- |
| Shared    | `maintenanceTypes.ts` (+ Zod); export from barrel (no chunker)                                     |
| Repo/host | `archiveMaintenanceHost.ts` + audit helpers; reuse enqueue/build/activate/reconcile/cascade        |
| IPC       | `serviceArchive:audit`, `:maintain`, `:getMaintenanceStatus`, `:cancelMaintenance` (+ preload/API) |
| UI        | Extend `ArchiveIndexStatus` / confirm dialogs — progress, cancel, retry, limitations               |
| Store     | `archiveStore` maintenance chrome                                                                  |
| Tests     | Audit non-mutation; interrupt/resume; deleted-text non-reintroduction; activation atomicity        |

### Duplication check

- Do **not** fork a second activate/enqueue path — orchestrate VRS-269 host.
- Rebuild input = `loadArchiveDocumentsForSource` only (never superseded chunk text).
- Reuse `assertArchiveDiskSpace`, live yield, `cascadeArchiveSearchIndexesForRun`.
- No cloud backup; no graph maintenance (VRS-284).

### Interface proposal

- Integrity report: missing / stale / corrupt / future-version / orphan rows; read-only on canonical.
- Maintenance ops: `audit`, `reconcile`, `scoped_rebuild`, `full_rebuild`, `compact` with checkpoints + pinned `deletionGeneration`.
- Atomic activate only when ready; prior generation remains searchable until then.
- Compaction: best-effort `VACUUM` + honest limitations (SQLite freelist / WAL / `.versai` residual).
- Backup-aware: refuse or queue while importBackup holds DB closed.

### Edge cases

- Post-delete rebuild must not revive purged text via `copyUnaffectedChunks` of other gens.
- Low disk fail-closed before activate.
- Cancel mid-op leaves prior active generation intact.
- Document physical erasure limits; test logical absence only.

### Test plan

- Audit does not mutate canonical rows
- Interrupt/resume rebuild; prior gen active until activate
- Deleted sources → empty docs → no private text in new gen
- typecheck / lint / npm test

### Scope cuts

- Cloud backup/restore
- Graph maintenance → VRS-284/289
- Collaborative sync

## Progress

**Date:** 2026-09-04
**Iteration:** 1 — one-pass implementation

### What shipped

- **Shared contracts:** `src/shared/serviceArchive/maintenanceTypes.ts` adds the op kinds
  (`audit`, `reconcile`, `scoped_rebuild`, `full_rebuild`, `compact`), an integrity report shape
  (missing / stale / corrupt / future_version / orphan), a checkpoint that pins model id,
  chunk profile version, retrieval profile version, and per-run `deletionGeneration`, and a
  closed enum of erasure limitations with honest, human-readable copy
  (`ARCHIVE_ERASE_LIMITATION_MESSAGES`). Barrel export from `serviceArchive/index.ts` — the
  chunker stays off the barrel so nothing in this file drags `node:crypto` into the renderer.
- **Main host:** `src/main/serviceArchive/archiveMaintenanceHost.ts` owns the orchestration:
  - `buildArchiveIntegrityReport` reads `archived_services`, `archive_chunks`,
    `archive_index_generations`, and `archive_chunks_fts` and returns typed issues + totals
    without mutating any row.
  - `runArchiveMaintenance` dispatches on op kind, records progress on an in-memory registry
    keyed by `requestId`, and cancels via `AbortController`.
  - Rebuild is resumable: `collectRunPlan` pins the checkpoint (`pinnedModelId`,
    `pinnedChunkProfileVersion`, `pinnedProfileVersion`, and per-run `deletionGeneration`);
    each `(run, source)` iteration re-reads `getArchivedService` and refuses when the archive
    was deleted or its `deletionGeneration` advanced. Documents are loaded via
    `loadArchiveDocumentsForSource` — never from prior chunk text — and `buildArchiveGeneration`
    plus `activateArchiveGeneration` from VRS-269 are reused verbatim so there is no second
    activate path. Disk is asserted before build and again immediately before activate.
  - Compaction runs a WAL checkpoint (TRUNCATE) when journal mode is `wal`, then
    `VACUUM`, and reports free-space delta, checkpointed pages, and the full closed set of
    erasure limitations. Refuses when the injected free-bytes provider is under
    `compactMinFreeBytes` or when the backup guard is armed — the refusal is preserved on the
    status record for the UI to render.
  - Backup coordination: `setArchiveMaintenanceBackupBusy` flips true from
    `app:importBackup` while the DB is closed; the host cancels in-flight requests and refuses
    new ones until the flag clears.
- **Runtime wiring:** `installRuntime.ts` sets `loadArchiveDocumentsForSource` as the
  maintenance loader alongside the ingest loader. Live-workload yielding is inherited from the
  shared provider so rebuild pauses (not fails) when ASR or presentation is busy.
- **IPC:** `src/main/ipc/handlers/serviceArchive.ts` registers
  `serviceArchive:audit`, `:maintain`, `:getMaintenanceStatus`, `:cancelMaintenance` behind
  the existing operator sender guard and `wrapHandler`/`archiveMaintenanceRequestSchema`.
  Preload (`src/preload/index.ts`) exposes them and `VersaiServiceArchiveApi` (in
  `src/shared/ipc/versaiApi.ts`) types them.
- **UI + store:** `archiveStore.ts` gains `runAudit`, `runMaintenance`, and
  `cancelMaintenance` actions; the index chrome now carries `auditReport`, `auditRunning`,
  `maintenance`, and `maintenanceInFlight`. `ArchiveIndexStatus.tsx` renders audit summary
  totals, latest maintenance progress line, compact result line, and the honest erasure
  limitations bullet list. `ArchiveConfirmDialog.tsx` gained `maintenance-full-rebuild` and
  `maintenance-compact` confirmation kinds with the copy the ticket requires. The workspace
  never touches Preview / Live / presentation stores — the
  `archiveLiveMutationInvariant.test.ts` still passes.
- **Tests:** `tests/unit/serviceArchive/archiveMaintenance.test.ts` covers audit
  non-mutation, stale/missing/orphan/future_version signals, rebuild resumability and yield,
  post-delete non-reintroduction of private text, deletionGeneration advance mid-flight,
  compaction limitations, low-disk refusal, backup-import refusal, and cancel plumbing.
  `archiveStoreVrs273.test.ts` is a jsdom smoke over the new store actions.

### Divergences from the plan

- The design review mentioned "queue" around backup import; the shipped behaviour is a hard
  refuse (with an honest error message) rather than a persistent queue, so no state has to
  survive the backup restart. The store surfaces the refusal on the maintenance record.
- Reconcile is exposed as its own maintenance op (`reconcile`) that wraps
  `reconcileArchiveIndexOrphans` plus a post-audit, matching the existing
  `serviceArchive:reconcile` IPC without duplicating it.

### Gates

- `npm run typecheck` — pass (both node + web tsc projects).
- `npm run lint` — pass, 0 warnings after `--fix`.
- `npm test` — 360 suites (1 skipped), 2350 tests pass; the archive folder is 16 suites /
  114 tests including the new maintenance + store smokes.

### Follow-ups

- VRS-284 owns graph maintenance; the audit report's `future_version` signal is the
  handshake point.
- VRS-274 (fault/privacy fixtures) should exercise this host end-to-end with a
  synthetic large corpus and injected disk pressure.

## Implementation review — iteration 1

**Bugbot:** CHANGES_REQUIRED (2 findings)

- High: Cancel hidden during maintenance — `runMaintenance` never stored `requestId` /
  optimistic running record until IPC returned, so Cancel never appeared mid-flight.
  Fixed: optimistic `status: 'running'` record written before `maintain` await; failure
  paths demote optimistic running/paused to failed.
- Medium: Rebuild always reports completed — `runRebuild` cleared `lastError` and returned
  `completed` even after loader/build `continue` failures. Fixed: preserve `lastError` and
  return `failed` + `errorMessage` when set; intentional skips (deleted / deletionGeneration)
  still complete cleanly. New test covers loader throw → failed.

**Security review:** PASS (no medium+). Operator gate on new IPCs; Zod-bound inputs;
canonical-only rebuild + deletionGeneration pin; backup guard cancels in-flight ops.

### Gates (post-fix)

- Targeted unit tests for maintenance host + store (see commit).
- Full `npm test` / typecheck / lint before PR.

## Completion summary

Shipped one-pass PR #190 (`e68f018` merge). Archive maintenance host reuses the VRS-269
build/activate/reconcile/cascade pipeline for integrity audit, resumable scoped/full rebuild,
orphan reconcile, and best-effort VACUUM with honest SQLite/WAL/backup residual limits.
Operator-gated IPC + Archive chrome (audit, rebuild/compact confirms, Cancel). Review fixes:
optimistic running record so Cancel works mid-flight; rebuild returns `failed` when source
loader/build errors leave `checkpoint.lastError`. Backup import cancels in-flight maintenance
and refuses new ops while the DB is closed. Physical wipe guarantees remain out of scope by
design. Next: VRS-274 epic verification gate.
