# VRS-194 — Ship workflow layouts and user presets

**Ticket:** VRS-194  
**Epic:** 35 — Dockable Workspace & UI Refresh  
**Status:** Complete  
**Updated:** 2026-09-01

---

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — add immutable built-in workflow layout factories + user preset CRUD on top of VRS-193 snapshots; remap Monitor (output-preview hide/reveal) and Editor Focus (maximize + exact snapshot restore); distinct from Reset Workspace Layout.

### Blast radius

| Area             | Paths                                                                                                    |
| ---------------- | -------------------------------------------------------------------------------------------------------- |
| Schema           | New `src/shared/workspaceLayoutPresets.ts`; extend snapshot marker handling in `applyWorkspaceLayout.ts` |
| Layout factories | New `buildWorkflowLayout.ts`; reuse `buildDefaultDockviewLayout` + Dockview hide/size                    |
| Dock shell       | `DockviewWorkspace.tsx` controller: apply preset, editor focus enter/exit, toggle output                 |
| Settings / IPC   | `workspaceUserPresets`, `activeWorkflowPresetId` on `AppSettings`; `settingsStore` CRUD                  |
| Main store       | Defaults + normalize user presets                                                                        |
| Chrome           | New `WorkspaceLayoutsMenu.tsx`; enable Monitor/Editor Focus in `WorkspaceHeader` + `TitleBar` via App    |
| Tests            | Preset normalize, workflow builders, apply marker, editor-focus round-trip, user CRUD                    |

### Duplication check

Reuse VRS-193 snapshot capture/apply, `focusOrReveal`, panel hide policy, reset path. No second persistence channel — user presets store full snapshots; built-ins use versioned factory markers (`__versaiBuiltinPreset`).

### Interface proposal

- `BuiltinWorkflowPresetId`: `default-live` | `planning-editing` | `scripture` | `media`
- `WorkspaceUserPreset`: `{ id, name, snapshot, updatedAt }`
- `normalizeWorkspaceUserPresets`, `normalizePresetName`, conflict helpers
- Snapshot dockview marker: `{ __versaiBuiltinPreset: id, version: 1 }`
- Settings: `workspaceUserPresets[]`, `activeWorkflowPresetId?: string | null`
- Controller: `applyBuiltinPreset`, `applyUserPreset`, `applyLayoutSnapshot`, `enterEditorFocus`, `exitEditorFocus`, `toggleOutputPreview`, `captureLayoutSnapshot`
- UI: Workspace Layouts menu (built-ins + user + save); Monitor/Editor Focus wired to controller

### Edge cases

Editor Focus stores pre-toggle snapshot in memory (exact restore includes user/custom layouts). Applying preset clears editor-focus return buffer. Missing panel IDs in user snapshots → apply fallback + diagnostic. Built-ins immutable. Reset stays VRS-193 default factory, not a named preset. Drag after preset clears active indication via `activeWorkflowPresetId`.

### Test plan

Unit: preset name normalize/conflicts; builtin marker apply; workflow layout panel presence; editor focus save/restore; user preset CRUD in settingsStore. Component: layouts menu lists built-ins. Gates: typecheck, lint, test.

---

## Implementation Review — Iteration 1

**Date:** 2026-09-01  
**Reviewers:** Bugbot (independent)

**Verdict:** CHANGES_REQUIRED → fixed in same session

| Dimension   | Verdict                 | Notes                                                                                                                                                                                                                               |
| ----------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Correctness | CHANGES_REQUIRED → PASS | User preset apply used stale `updatedAt` and was dropped by `updateWorkspaceLayout`; Editor Focus could persist maximized layout; Monitor toggle desynced focus state; `editor-focus` was incorrectly persisted as active preset id |
| Edge cases  | CHANGES_REQUIRED → PASS | Save/replace during Editor Focus now uses `captureWorkingLayoutSnapshot`; hydrate strips stale `editor-focus` active id                                                                                                             |
| Testing     | PASS                    | Added `settingsStore.workspacePresets.test.ts`; extended workflow/apply/menu tests                                                                                                                                                  |
| Gates       | PASS                    | `npm run typecheck`, `npm run lint`, `npm test` (1801 pass), `npm run build`                                                                                                                                                        |

**Fixes applied:** fresh `updatedAt` on user preset apply; persist guard re-check inside debounced callback; set `editorFocusActiveRef` before maximize; `captureWorkingLayoutSnapshot`; Monitor clears `editorFocusActive`; Editor Focus no longer writes `activeWorkflowPresetId`.

**Final verdict:** PASS

---

## Completion Summary

**Date:** 2026-09-01

Shipped workflow layouts and user presets on top of VRS-193 workspace snapshots.

### What shipped

- **Built-in layouts:** Default / Live Operation, Planning & Editing, Scripture, and Media via immutable factory markers (`__versaiBuiltinPreset`) in `workspaceLayoutPresets.ts` and `buildWorkflowLayout.ts`.
- **Editor Focus:** Toggle maximizes Editor/Viewer and restores the exact pre-toggle snapshot from memory; persist is suppressed while active; save/replace uses the working (pre-focus) layout.
- **User presets:** Up to 20 named presets with save, apply, rename, replace, and delete in `settingsStore`; names normalized case-insensitively with conflict detection.
- **UI:** `WorkspaceLayoutsMenu` in the workspace header lists built-ins, Editor Focus, user presets, and “Save Current Layout”; Monitor and Editor Focus buttons re-enabled and wired to Dockview controller actions.
- **Separation from reset:** Reset Workspace Layout (VRS-193) remains distinct and sets active preset to `default-live`.

### Issues encountered

1. **Stale snapshot on user preset apply** — Applying a saved preset passed the stored `updatedAt`, which lost races against newer persisted layouts. Fixed by stamping `Date.now()` on apply.
2. **Editor Focus persist race** — Maximize fired layout-change persist before the focus guard was set. Fixed by setting the guard first, bumping persist generation, and re-checking the guard in the debounced callback.
3. **Monitor / focus desync** — `toggleOutputPreview` cleared internal focus state without updating App UI state. Fixed by syncing `editorFocusActive` in `handleToggleOutput`.
4. **Persisted `editor-focus` id** — Active preset id was written on focus toggle, causing incorrect menu state after restart. Editor Focus is now session-local UI state only; hydration strips legacy `editor-focus` values.

### Verification

- `npm run typecheck` — pass
- `npm run lint` — pass
- `npm test` — 1801 passed (1 skipped)
- `npm run build` — pass
- Tests: `workspaceLayoutPresets`, `buildWorkflowLayout`, `applyWorkspaceLayout`, `workspaceLayoutsMenu`, `settingsStore.workspacePresets`, `dockviewWorkspace`
