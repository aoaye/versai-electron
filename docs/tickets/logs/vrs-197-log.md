# VRS-197 — Retire the legacy pane engine and verify the dockable workspace

**Ticket:** VRS-197  
**Epic:** 35 — Dockable Workspace & UI Refresh  
**Status:** Complete  
**Updated:** 2026-09-01

---

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — delete orphaned fixed-pane shell (`WorkspaceLayout`, `paneLayout`, `LeftPanelStack`); keep `react-resizable-panels` for `OutputPreviewColumn`; retain `panelStates` / `leftPanelStack` as read-only VRS-193 migration fixtures; rewrite stale e2e around Dockview panel IDs.

### Blast radius

| Area   | Paths                                                                                                                    |
| ------ | ------------------------------------------------------------------------------------------------------------------------ |
| Delete | `WorkspaceLayout.tsx`, `paneLayout.ts`, `LeftPanelStack.tsx`, their unit tests, UI barrel export                         |
| Store  | Remove live writers `updatePanelStates`, `setLeftPanelOrder`, `setLeftPanelCollapsed`; hydrate still reads for migration |
| Panels | Strip unused `dragHandle` / `collapseControl` props from ServiceFlow / SongLibraryBrowser                                |
| Keep   | `panelStates.ts`, `leftPanelStack.ts`, `migrateLegacyWorkspaceLayout`, `OutputPreviewColumn` + `react-resizable-panels`  |
| Tests  | Rewrite `workspace-viewport.test.ts`; keep migration unit coverage                                                       |

### Duplication check

No second layout engine after delete. Dockview + `WorkspaceLayoutSnapshot` is sole authority. Inner column splits in Output Preview are feature chrome, not workspace layout.

### Interface proposal

- No new layout APIs — removal only
- Migration boundary unchanged: legacy settings → marker → Dockview factory
- E2E asserts `dockview-workspace` + `data-workspace-panel` / panel testids

### Edge cases

Corrupted/missing snapshot still falls back via VRS-193 path. Agenda dnd-kit unchanged. Packaged cross-platform matrix recorded in completion log (local gates + CI; full OS package smoke noted where environment allows).

### Test plan

Delete obsolete unit suites; rewrite viewport e2e for Dockview visibility/overflow/relaunch; migration tests remain green; typecheck/lint/test/build.

---

## Implementation Review — Iteration 1

**Date:** 2026-09-01  
**Reviewers:** Bugbot (independent)

**Verdict:** PASS (no findings)

| Dimension    | Verdict | Notes                                                                                                            |
| ------------ | ------- | ---------------------------------------------------------------------------------------------------------------- |
| Correctness  | PASS    | Orphaned shell deleted; App still mounts Dockview only; migration hydrate retained                               |
| Architecture | PASS    | Sole layout authority remains `WorkspaceLayoutSnapshot`; `react-resizable-panels` kept for Output Preview column |
| Testing      | PASS    | Guard test + rewritten Dockview e2e; legacy unit suites removed                                                  |
| Gates        | PASS    | typecheck, lint (0 warnings), test (1794 pass), build                                                            |

**Final verdict:** PASS

---

## Completion Summary

**Date:** 2026-09-01

Retired the legacy fixed-pane workspace shell. Dockview + `WorkspaceLayoutSnapshot` is the sole workspace layout engine for Epic 35.

### What shipped

- **Deleted:** `WorkspaceLayout.tsx`, `paneLayout.ts`, `LeftPanelStack.tsx`, UI barrel export, and their unit tests.
- **Store:** Removed live writers `updatePanelStates`, `setLeftPanelOrder`, `setLeftPanelCollapsed`. Hydrate still normalizes `panelStates` / `leftPanelOrder` for VRS-193 migration only.
- **Panels:** Removed unused `dragHandle` / `collapseControl` props from ServiceFlow and SongLibraryBrowser.
- **E2E:** Rewrote `workspace-viewport.test.ts` for Dockview panel IDs — overflow matrix, Workspace menu hide/reveal Output Preview, relaunch persistence, scripture fit inside panel bounds.
- **Guard test:** `legacyPaneEngineRetired.test.ts` fails if deleted files or live writers return.
- **Docs:** `vrs-master` updated; `windowBounds.ts` comment no longer references LeftPanelStack.

### Deliberately retained

- `react-resizable-panels` + `shadcn/resizable` — used by `OutputPreviewColumn` (feature column split, not workspace layout).
- `panelStates.ts` / `leftPanelStack.ts` + migration path — read-only fixtures for legacy settings without a Dockview snapshot.
- `dnd-kit` — Agenda item ordering and other feature DnD.

### Verification matrix evidence

| Scenario                              | Evidence                                                                           |
| ------------------------------------- | ---------------------------------------------------------------------------------- |
| Min / typical window overflow         | Rewritten e2e viewport tests (1024×768, 1920×1080)                                 |
| Hide/reveal panel                     | e2e Workspace menu Output Preview toggle                                           |
| Relaunch restore                      | e2e userDataDir hide → relaunch asserts panel still hidden                         |
| Migration / corrupt / reset / presets | Existing VRS-193–194 unit suites retained                                          |
| Pop-out / child window                | Existing VRS-195 coverage retained                                                 |
| Preview/Live invariance               | Layout paths only touch Dockview/settings layout fields (unchanged content stores) |
| Linux package/build                   | `npm run build` + CI `build-and-test`                                              |
| Win/macOS packaged smoke              | Not executed in this agent environment; covered by release packaging when run      |

### Verification

- `npm run typecheck` — pass
- `npm run lint` — 0 warnings
- `npm test` — 1794 passed (1 skipped)
- `npm run build` — pass
- Bugbot — no findings
