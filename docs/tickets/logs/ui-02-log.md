# UI-02 Log — Polish Dockview Theme, Drop-Target Visuals & Collapsible Panel Stacks

## Design Review

- **Status:** Reviewed with Design Notes (2026-11-18, Reviewer `c5f953aa-0e6c-468b-aa9d-739b79861920`)
- **Root Cause Identified:**
  1. **Missing Dockview v8 theme variables & dead CSS selectors (`src/renderer/src/workspace/dockviewTheme.css`):** Replacing `.dockview-theme-dark` with `.dockview-theme-versai` dropped the `--dv-*` base variables scoped to built-in `.dockview-theme-*` classes (`--dv-tabs-and-actions-container-height`, `--dv-drag-over-background-color`, `--dv-drag-over-border`, `--dv-drag-over-border-color`, etc.), `dockviewTheme.css` used non-existent `--dv-overlay-background-color` and v7 `.tabs-container .tab` selectors instead of `.dv-drop-target-anchor` / `.dv-drop-target-selection` / `.dv-tabs-container .dv-tab`, and hardcoded dark fallback values incompatible with `.light` theme (`src/renderer/src/assets/theme.css`, `src/renderer/src/popout_index.tsx`).
  2. **`panel.api.setConstraints` is a no-op in `dockview-core` (`node_modules/dockview-core/dist/package/main.cjs.js:11653-11660`, `11234-11301`):** `DockviewPanel` forwards `onDidSizeChange` to `this.group.api.setSize`, but does **not** forward `onDidConstraintsChangeInternal` to `DockviewGroupPanel`. Calling `live.api.setConstraints(...)` in `buildDefaultDockviewLayout.ts` and `workspacePanelActions.ts` silently fails to override `minimumHeight` (`120px`), keeping `live-transcript` tall and starving `library-browser` / `media-browser` on default layouts.
  3. **Tab focus on build & project open (`buildDefaultDockviewLayout.ts`, `App.tsx`):** `buildDefaultDockviewLayout` adds `live-transcript` last (activating it), and `handleProjectOpenSuccess` (`App.tsx:1394`) does not refocus `'editor-viewer'` when opening a project while `'archive'` or `'service-review'` was focused.
  4. **Uncollapsible stacked panels:** Non-edge grid groups do not natively collapse in `dockview-core`; collapsing stacked panes requires setting group constraints (`minimumHeight` / `maximumHeight` via `group.api.setConstraints`) + hiding `.dv-content-container`, yielding vertical space to sibling panes in the same column without closing them.
- **Blast Radius:**
  - `src/renderer/src/workspace/versaiDockviewTheme.ts`
  - `src/renderer/src/workspace/dockviewTheme.css`
  - `src/renderer/src/workspace/workspacePanelActions.ts`
  - `src/renderer/src/workspace/VersaiDockviewTab.tsx`
  - `src/renderer/src/workspace/DockviewWorkspace.tsx`
  - `src/renderer/src/workspace/buildDefaultDockviewLayout.ts`
  - `src/renderer/src/workspace/applyWorkspaceLayout.ts`
  - `src/renderer/src/App.tsx`
  - `tests/unit/dockviewWorkspace.test.tsx`, `tests/unit/versaiDockviewTab.test.tsx`, `tests/unit/workspacePanelActions.test.ts`, `tests/unit/applyWorkspaceLayout.test.ts`, `tests/unit/buildWorkflowLayout.test.ts`

## Implementation Review — Iteration 1

- **Verdict:** **CHANGES_REQUIRED** (2026-11-18, Reviewer `56422bdc-b2e5-42bc-acad-b8160072f19c`)
- **Findings:**
  1. Collapsed state & expanded heights were lost across `toJSON()` -> `fromJSON()` because `DockviewGroupPanelModel.toJSON()` does not serialize `_explicitConstraints` or DOM `data-collapsed`, causing `fromJSON()` to clamp groups back to `minimumHeight` (`120px`/`160px`).
  2. Reading `panel.api.height` (content height) and passing it to `setSize({ height })` (group height) shrank expanded panels by `~30px` per toggle cycle.
  3. `reconcileCollapsedWorkspacePanels` had an unreachable `else if` branch after `isWorkspacePanelCollapsed` short-circuited on `data-collapsed="true"`, and `maximizeWorkspacePanel` did not auto-expand collapsed panels before maximizing.
  4. Standalone columns (`output-preview`) and simultaneous collapse of all left-stack panels needed guards, inactive multi-tab synchronization (`onDidGroupChange`, `onDidLayoutChange`), and a real `createDockview` round-trip test.
- **Fixes Applied:**
  - Persisted `versaiCollapsed` and `versaiExpandedHeight` via `panel.api.updateParameters` + `captureWorkspaceLayoutDockview` (`applyWorkspaceLayout.ts`), and restored them via `restoreCollapsedWorkspacePanels` after `fromJSON` and before `applyLiveTranscriptVisibility`.
  - Updated `resolvePanelGroupHeight` to prefer `group?.api?.height` over `panel.api.height`.
  - Removed the dead branch in `reconcileCollapsedWorkspacePanels`, auto-expanded collapsed panels in `maximizeWorkspacePanel`, restricted collapse to `left` / `bottom` regions with left-stack accordion protection, synced inactive tabs in `VersaiDockviewTab.tsx`, and added real `createDockview` round-trip tests.

## Implementation Review — Iteration 2

- **Verdict:** **CHANGES_REQUIRED** (2026-11-18, Reviewer `56422bdc-b2e5-42bc-acad-b8160072f19c`)
- **Findings:**
  1. Moving `media-browser` or `service-flow` into a standalone horizontal column (`right` of `output-preview`) or hiding sibling panels left a panel statically marked collapsible (`defaultRegion`), causing it to collapse into an empty `800px` shell.
  2. `App.tsx` project-open focus logic (`pendingFocusEditorRef`, `handleDockviewControllerReady`, `handleProjectOpenSuccess`) lacked direct unit test coverage, and `package-lock.json` had unrelated working-tree changes.
- **Fixes Applied:**
  - Added `isPanelInLiveVerticalStack` & `isWorkspacePanelCollapsibleNow` checking the live `.dv-view` -> `.dv-view-container` -> `.dv-split-view-container.dv-vertical` hierarchy (`visibleCount >= 2`), and preserved `Math.max` `minHeightPx` across `group.panels` when unmerging/expanding.
  - Updated `VersaiDockviewTab.tsx` to use `isWorkspacePanelCollapsibleNow` dynamically.
  - Extracted `requestEditorFocusOnProjectOpen` & `flushPendingEditorFocusOnReady` in `workspacePanelActions.ts`, wired them into `App.tsx`, and added unit coverage plus a real `createDockview` standalone-column refusal test.
  - Reverted unrelated `package-lock.json` modifications.

## Implementation Review — Iteration 3

- **Verdict:** **PASS** (2026-11-18, Reviewer `56422bdc-b2e5-42bc-acad-b8160072f19c`)
- **Dimensions:** UX (PASS), Correctness (PASS), Edge cases (PASS), Performance (PASS), Testing (PASS), Architecture (PASS), Consistency (PASS).
- **Quality Gates (Verified in Iteration 3):**
  - `npm run typecheck`: PASS (`0` errors)
  - `npm run lint`: PASS (`0` errors; `2` pre-existing warnings in unrelated `src/renderer/src/App.tsx:904` and `tests/unit/outputs/useOutputPayloadSync.test.tsx:18`)
  - Targeted workspace Jest suites (`workspacePanelActions.test.ts`, `versaiDockviewTab.test.tsx`, `dockviewWorkspace.test.tsx`, `applyWorkspaceLayout.test.ts`, `buildWorkflowLayout.test.ts`, `workspaceLayoutSnapshot.test.ts`, `workspacePanels.test.ts`, `workspaceMenu.test.tsx`): PASS (`8/8` suites, `58/58` tests)
  - Full `npm test --coverage` (run in Iteration 1): exited `1` (`417/430` suites passing) due to `13` unrelated pre-existing Windows-only path/CRLF/symlink suites (`modelManager.test.ts`, `vectorIndex.test.ts`, `replayHarness.test.ts`, `lyricFollowingReplay.test.ts`) and parallel-load timeouts/thresholds. Playwright e2e (`tests/e2e/workspace-viewport.test.ts`) was not executed in this run.

## Completion Summary

1. **`versaiDockviewTheme.ts` & `dockviewTheme.css`:** Adopted Dockview spaced theme configuration (`gap: 6`, `edgeGroupCollapsedSize: 36`, `dndOverlayMounting: 'absolute'`, `dndPanelOverlay: 'group'`, `dndTabIndicator: 'line'`, `tabAnimation: 'smooth'`) with full `--dv-*` dark/light CSS variable mappings, rounded group/tab chrome, and high-contrast `.dv-drop-target-anchor` / `.dv-drop-target-selection` / `.dv-tab--reorder-*` visuals.
2. **`workspacePanelActions.ts`, `VersaiDockviewTab.tsx`, `applyWorkspaceLayout.ts` & `DockviewWorkspace.tsx`:** Implemented per-panel stack collapse/expand controls via `group.api.setConstraints` + `data-collapsed`, dynamic `.dv-split-view-container.dv-vertical` verification, accordion sibling expansion, maximize/focus auto-expansion, `MutationObserver` light/dark sync, and full persistence of `versaiCollapsed` / `versaiExpandedHeight` across `toJSON()` -> `fromJSON()`.
3. **`buildDefaultDockviewLayout.ts` & `App.tsx`:** Rebalanced default column/row sizes for `Library` and `Media Browser`, collapsed `Live transcript` cleanly via group constraints on initial build, and ensured `Editor / Viewer` receives focus on project open (including deferred focus during startup auto-open via `requestEditorFocusOnProjectOpen` / `flushPendingEditorFocusOnReady`).
4. **Tests:** Expanded `workspacePanelActions.test.ts`, `versaiDockviewTab.test.tsx`, `dockviewWorkspace.test.tsx`, and `applyWorkspaceLayout.test.ts` with real `dockview-core` (`createDockview`) integration tests (8/8 workspace suites, 58/58 tests passing).

## Follow-up Polish (User Feedback)

- **Removed Active Tab Blue Underline (`dockviewTheme.css`):** Removed `.versai-dockview-tab--active::after` so active tabs rely cleanly on elevated background + primary text contrast against muted inactive tabs without a blue underline.
- **Equal Tab Scaling in Narrow Side Panels (`dockviewTheme.css`):** Added `flex-shrink: 1; min-width: 56px; overflow: hidden;` on horizontal `.dv-tab` items and `min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;` on `.dv-default-tab-content` so multiple tabs in narrow side columns scale down together cleanly instead of clipping the outer tab.
