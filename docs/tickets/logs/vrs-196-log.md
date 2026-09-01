# VRS-196 — Unify workspace chrome, responsive behavior, and commands

**Ticket:** VRS-196  
**Epic:** 35 — Dockable Workspace & UI Refresh  
**Status:** Complete  
**Updated:** 2026-09-01

---

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — unify Dockview tab chrome via shared component + registry titles; strip duplicate panel title rows; add TitleBar Workspace menu and workspace keyboard shortcuts; defer legacy file deletion to VRS-197.

### Blast radius

| Area            | Paths                                                                          |
| --------------- | ------------------------------------------------------------------------------ |
| Dockview chrome | New `VersaiDockviewTab.tsx`, `dockviewTheme.css`, `DockviewWorkspace.tsx`      |
| Panel bodies    | `ServiceFlow.tsx`, `SongLibraryBrowser.tsx`, `LiveTranscriptPanel.tsx`         |
| Commands        | New `WorkspaceMenu.tsx`, `TitleBar.tsx`, `WorkspaceHeader.tsx` (dedupe)        |
| Shortcuts       | `types.ts`, `keyboardShortcuts.ts`, `useGlobalKeyboardShortcuts.ts`, `App.tsx` |
| Tests           | `versaiDockviewTab.test.tsx`, panel header tests, shortcut tests               |

### Duplication check

Reuse `workspacePanels.ts` titles, `workspacePanelActions.ts` menu entries, existing `WorkspacePanelsMenu` / `WorkspaceLayoutsMenu` item builders. No second tab styling system — extend Dockview theme tokens only.

### Interface proposal

- `VersaiDockviewTab` — registry-backed title, focus ring, hide-close policy, active underline
- `WorkspaceMenu` — TitleBar dropdown: focus panels, layout presets, monitor, editor focus, panel actions
- Extend `KeyboardShortcuts` with `workspace` category actions (focus panels, toggle preview/focus, maximize, cycle)
- Panel chrome props (`dragHandle`, `collapseControl`) kept optional for LeftPanelStack tests until VRS-197

### Edge cases

Shortcut dispatch blocked in text-entry/deck-editor scopes. Monitor/Editor Focus removed from TitleBar View menu (Workspace menu only + toolbar). Library Songs/Scriptures mode tabs retained. Floated/pop-out tabs use same chrome component.

### Test plan

Unit: VersaiDockviewTab title/close policy; workspace shortcut matching; panel headers omit duplicate titles. Component: WorkspaceMenu lists panels. Gates: typecheck, lint, test.

---

## Implementation Review — Iteration 1

**Date:** 2026-09-01  
**Reviewers:** Bugbot (independent)

**Verdict:** CHANGES_REQUIRED → fixed in same session

| Dimension   | Verdict                 | Notes                                                                    |
| ----------- | ----------------------- | ------------------------------------------------------------------------ |
| Correctness | CHANGES_REQUIRED → PASS | WorkspaceMenu showed `DEFAULT_SHORTCUTS` instead of user-merged bindings |
| Consistency | PASS                    | Reuses registry titles, workspacePanelActions, existing Dropdown/ tokens |
| Testing     | PASS                    | Tab policy, menu trigger, workspace shortcut dispatch tests added        |
| Gates       | PASS                    | typecheck, lint, test (1813 pass), build                                 |

**Fix applied:** `WorkspaceMenu` accepts `shortcuts` prop and uses `mergeWithDefaults`.

**Final verdict:** PASS

---

## Completion Summary

**Date:** 2026-09-01

Unified workspace chrome on top of the Dockview shell from VRS-192–195.

### What shipped

- **`VersaiDockviewTab`:** Registry-backed tab titles, accessible hide control for closable panels, active underline, focus-visible rings via `dockviewTheme.css`.
- **Duplicate header removal:** Agenda toolbar-only; Library keeps Songs/Scriptures mode tabs; Live transcript body-only (title on Dockview tab). Obsolete drag/collapse slots no longer rendered in production.
- **`WorkspaceMenu` in TitleBar:** Single menu for focus/reveal panels, maximize/float/hide, Output Preview toggle, Editor Focus, built-in/user layouts, reset. Replaced the old View menu Monitor/Focus items.
- **Workspace keyboard shortcuts:** New `workspace` category in Settings — `Ctrl+Alt+1–6` focus panels, `Ctrl+Shift+O/E/M` for preview/focus/maximize, `` Ctrl+` `` cycle panels. Dispatch respects text-entry/deck-editor scopes.
- **Toolbar quick actions:** WorkspaceHeader Layouts/Panels/Monitor/Editor Focus retained as fast-access controls alongside the TitleBar menu.

### Deferred to VRS-197

- Deleting `LeftPanelStack.tsx`, `WorkspaceLayout.tsx`, and legacy left-panel persistence helpers (files remain but are unused by App).

### Verification

- `npm run typecheck` — pass
- `npm run lint` — pass
- `npm test` — 1813 passed (1 skipped)
- `npm run build` — pass
- Tests: `versaiDockviewTab`, `workspaceMenu`, `useGlobalKeyboardShortcuts`, `ServiceFlow.collapse`, `LiveTranscriptPanel`
