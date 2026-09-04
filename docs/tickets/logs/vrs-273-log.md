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
