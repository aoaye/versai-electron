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
