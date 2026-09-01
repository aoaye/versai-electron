# VRS-193 — Persist, migrate, recover, and reset workspace layouts

**Ticket:** VRS-193  
**Epic:** 35 — Dockable Workspace & UI Refresh  
**Status:** Complete  
**Updated:** 2026-09-01

---

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — introduce one versioned `WorkspaceLayoutSnapshot` as the sole layout source of truth in settings and autosave/crash recovery; migrate legacy `PanelStates` + `leftPanelOrder` once; add layout-only Reset. Do not fold presets, Monitor/Editor Focus remapping, or OS pop-outs into this ticket.

### Blast radius

| Area                | Paths / callers                                                                                                                                                                     |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema / validation | New `src/shared/workspaceLayoutSnapshot.ts`; export via `AppSettings` / `AutosaveSession`. Keep `panelStates.ts` / `leftPanelStack.ts` as read-only migration inputs until VRS-197. |
| Default layout      | `buildDefaultDockviewLayout.ts` — reuse for reset + corrupt fallback.                                                                                                               |
| Dock shell          | `DockviewWorkspace.tsx` — restore via `fromJSON`, persist via debounced `toJSON`, expose reset.                                                                                     |
| Settings / IPC      | `settingsStore.ts`, `src/main/store.ts`, existing `settings:update` (no new channel).                                                                                               |
| Autosave / crash    | `autosave/engine.ts`, `restoreSession.ts` — replace `panelStates` capture with snapshot.                                                                                            |
| App / chrome        | Reset entry on Panels / View toolbar; Monitor/Editor Focus stay disabled (VRS-194).                                                                                                 |
| Tests               | New snapshot fixtures; extend store, autosave, restoreSession, dockviewWorkspace.                                                                                                   |

### Duplication check

Snapshot is sole live authority — do not dual-write `PanelStates`. Reuse Dockview `toJSON`/`fromJSON` and `buildDefaultDockviewLayout`. Debounce layout IPC separately from autosave.

### Interface proposal

- `WorkspaceLayoutSnapshot` `{ schemaVersion: 1, presetOrigin, updatedAt, dockview, floating? }`
- `normalizeWorkspaceLayoutSnapshot` / `migrateLegacyWorkspaceLayout` / `resolveWorkspaceLayoutInput`
- Settings: `updateWorkspaceLayout` / `resetWorkspaceLayout`
- DockviewWorkspace: restore on ready, debounced persist with generation token, flush on dispose
- Autosave session carries snapshot; legacy crash files do not synthesize layout from `panelStates` alone

### Edge cases

Corrupt / future version / missing editor → default + diagnostic + persist repair. Off-screen floats clamped by Dockview bounds. Migration idempotent. Rapid drag does not flood IPC or race reset. Live-transcript settings visibility stays orthogonal to Hide.

### YAGNI / defer

Presets + Monitor/Editor Focus → VRS-194; OS pop-outs → VRS-195; delete legacy layout → VRS-197; per-document → Epic 36.

### Test plan

Normalize/migrate unit fixtures; main-store backup round-trip; autosave/crash restore; Dockview restore/fallback/reset component tests; gates.

---

## Implementation Review

### Iteration 1 — CHANGES_REQUIRED

Missing vs invalid conflated (legacy re-migrate over future blobs); stale IPC could beat reset; TitleBar still wrote `panelStates`; crash restore synthesized layout from `panelStates` alone; custom layouts double-applied on startup.

### Iteration 2 — CHANGES_REQUIRED

Prior fixes landed, but corrupt layouts were sanitized in `getAppSettings` before renderer diagnostics/persist repair could run.

### Iteration 3 — PASS

`getAppSettings` warns + persists default/migrate repair; stale `updatedAt` guards; TitleBar View controls disabled; no layout dual-write; crash restore prefers explicit snapshot only; double-apply guarded via `lastEmittedSnapshotRef`. Bugbot: no bugs. Gates: typecheck, lint, test, build green.

| Dimension    | Verdict  |
| ------------ | -------- |
| UX           | PASS     |
| Correctness  | PASS     |
| Edge cases   | PASS     |
| Performance  | PASS     |
| Testing      | PASS     |
| Architecture | PASS     |
| Consistency  | PASS     |
| **Overall**  | **PASS** |

---

## Completion Summary

Shipped versioned `WorkspaceLayoutSnapshot` as the sole Dockview layout authority in settings and autosave.

**What changed**

- Shared schema/validation (`workspaceLayoutSnapshot.ts`) with absent vs invalid resolution, legacy migration markers, and size bounds.
- Main store resolves/migrates/repairs on read (persist + `console.warn` for corrupt/future); rejects stale `updatedAt` writes.
- Settings store hydrates snapshot, `updateWorkspaceLayout` / `resetWorkspaceLayout`, mounts Dockview only after `settingsHydrated`.
- `DockviewWorkspace` restores via `applyWorkspaceLayoutSnapshot`, debounced 400ms persist, generation token, reset controller, re-apply for crash recovery pushes.
- Autosave session includes snapshot; crash restore never synthesizes layout from `panelStates` alone.
- Panels menu: “Reset Workspace Layout…” with confirm; TitleBar Monitor/Focus disabled until VRS-194.
- Tests across snapshot, apply, store, autosave, restoreSession, dockview, and displayTemplates mock call-order fix.

**Issues encountered**

- Race between reset and in-flight drag persist → `updatedAt` guards in renderer + main.
- Corrupt blob sanitized before diag → persist repair + warn in `getAppSettings`.
- Double `fromJSON` on cold start → mark `lastEmitted` after successful restore.
- Persist-on-read shifted store mock call index → use last `set` in displayTemplates test.

**Gates:** `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` — pass.
