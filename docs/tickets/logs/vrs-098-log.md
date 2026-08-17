# VRS-098 — Split IPC into domain modules and retire raw SQL channels

**Ticket:** VRS-098
**Epic:** 23 — Foundation Refactor + Layout
**Status:** In progress
**Opened:** 2026-08-18

## Design Review

**Date:** 2026-08-18
**Tree:** `vrs-098` from `main` at `c84eeb1` (post VRS-097 + VRS-107)
**Verdict:** **Proceed**

### Blast radius

- `src/main/ipcHandlers.ts` (2,270 lines) → `src/main/ipc/handlers/*` + 29-line registrar
- `src/preload/index.ts` — remove `db` namespace
- `src/shared/types.ts` — remove `db` from `VersaiAPI`; split into `Versai*Api` interfaces
- `src/main/diagnostics/ipc.ts` — already modular; adopt `wrapHandler` in follow-up if not in first pass
- `tests/unit/ipcHandlers.test.ts`, `tests/unit/projectRoundTrip.test.ts`
- All renderer `window.api.*` callers — shape unchanged except `db` removal (zero call sites found)

### Duplication check

- `wrapHandler()` replaces ~90 identical try/catch envelope blocks
- `registerDiagnosticsHandlers` already exists — keep separate, called from registrar

### Interface proposal

- `src/main/ipc/wrapHandler.ts`, `schemas.ts`, `registerIpcHandlers.ts`
- `src/main/ipc/handlers/{config,window,fs,display,settings,app,songs,slides,project,bible,media,outputs}.ts`
- `src/shared/ipc/versaiApi.ts` — composed `VersaiAPI`

### Edge cases

- Handlers returning business-logic `{ success: false }` — `wrapHandler` pass-through
- `ipcMain.on` relays (audience/stage/stream sync) — no envelope
- `get-config`, window controls — no `IpcResponse` envelope
- Legacy `project.create` preload arity (2 vs 4 typed args) — unchanged per ticket; file separately if needed

### Test plan

- Unit: `wrapHandler` success/error/non-Error/validation
- Extend `ipcHandlers.test.ts` — no `db:query`
- Existing handler registration test still passes

**Proceed.**

## Implementation Summary

Split monolithic `ipcHandlers.ts` (2,270 lines) into domain modules under `src/main/ipc/handlers/` with a 29-line `registerIpcHandlers.ts` orchestrator.

| Module                    | Role                                                                        |
| ------------------------- | --------------------------------------------------------------------------- |
| `wrapHandler.ts`          | Shared `IpcResponse` envelope, error normalization, optional Zod validation |
| `schemas.ts`              | `pathSchema`, `idSchema` for fs/id handlers                                 |
| `handlers/*.ts`           | 12 domain registrar modules                                                 |
| `shared/ipc/versaiApi.ts` | 14 `Versai*Api` interfaces composed into `VersaiAPI`                        |

**Removed:** `db:query` and `db:execute` from main process, preload, and `VersaiAPI` (zero renderer call sites).

**Also migrated:** `diagnostics/ipc.ts` to `wrapHandler`.

**Tests:** `tests/unit/ipc/wrapHandler.test.ts` (6 cases); updated `ipcHandlers.test.ts`.

**Quality gates:** typecheck 0 errors; lint pass; 413/413 tests pass.
