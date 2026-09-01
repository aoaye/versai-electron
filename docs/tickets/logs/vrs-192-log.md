# VRS-192 — Enable controlled docking, tabbing, floating, and maximize

**Ticket:** VRS-192  
**Epic:** 35 — Dockable Workspace & UI Refresh  
**Status:** Complete  
**Updated:** 2026-09-01

---

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — enable Dockview DnD / in-window floating / maximize under panel policy; Workspace menu for hide/reveal; no OS pop-outs (VRS-195) or persistence (VRS-193).

### Blast radius

| Area            | Paths                                                                                   |
| --------------- | --------------------------------------------------------------------------------------- |
| Panel policy    | `src/shared/workspacePanels.ts` — `floatable`, `maximizable`, `popOutEligible`          |
| Dock shell      | `DockviewWorkspace.tsx`, new `workspacePanelActions.ts`                                 |
| Operator chrome | `WorkspaceHeader.tsx` View toolbar — Panels menu                                        |
| App wiring      | `App.tsx` — controller / presence / active-panel callbacks                              |
| Keyboard        | Focus panel content root only when focus is outside; Panels menu + `keyboardNavigation` |
| Tests           | `workspacePanels`, `workspacePanelActions`, `dockviewWorkspace`                         |

### Duplication check

Use Dockview built-ins gated by registry policy; keep singleton enforcement in existing helpers.

### Interface proposal

- Policy fields on `WorkspacePanelDefinition`; all `popOutEligible: false`.
- Remove `disableDnd` / `disableFloatingGroups`; `floatingGroupBounds: 'boundedWithinViewport'`.
- Tab context menu: maximize / float / Hide; never popout.
- `DockviewWorkspaceController` + Panels menu; Editor `closePolicy: 'required'`.

### Edge cases

Required Editor cannot Hide; reveal re-adds singleton; floating stays in viewport; live-transcript settings visibility ≠ operator Hide; never touch output windows.

### YAGNI / defer

Chrome polish → VRS-196; Monitor/Editor Focus → VRS-194; OS pop-outs → VRS-195; persistence → VRS-193.

### AC note

Six registry tools including Live transcript (ticket prose previously said five).

### Test plan

Policy + context-menu shape; reveal without duplicate; focus non-steal; live-transcript without remount; DnD/float contract; active-panel menu enablement.

---

## Implementation Review

### Iteration 1 — CHANGES_REQUIRED

Focus steal on active-panel change; maximize/float/Hide lacked keyboard paths; dead `intentionalHideRef`; missing tests; App remount wiped layout on live-transcript toggle (Bugbot).

### Iteration 2 — CHANGES_REQUIRED

Fixed focus gating, Panels-menu actions, `keyboardNavigation`, remount removal, tests. Remaining: App `workspaceActivePanelId` stale after Dockview tab focus (Hide wrongly disabled).

### Iteration 3 — PASS

`onActivePanelChange` bridges Dockview → App; `workspaceActivePanelActions` drives menu enablement; tests cover Editor vs Agenda Hide. Gates: typecheck, lint, targeted suites green. Independent review overall **PASS**.

---

## Completion summary

Enabled controlled Dockview docking for VRS-192:

- Extended panel registry with `floatable` / `maximizable` / `popOutEligible` (pop-out deferred).
- Enabled DnD + bounded in-window floating + maximize/restore via Dockview builtins and policy-gated tab menus (Hide for hideable panels; Editor required).
- Added Workspace **Panels** menu (registry titles including “Output Preview”) with focus/reveal and keyboard-reachable maximize / float / Hide for the active panel.
- Active-panel focus focuses content root only when focus is outside the panel; `keyboardNavigation` enabled; live-transcript visibility updates without remounting the shell.
- Tests cover policy, menu labels, reveal-without-dup, focus non-steal, live-transcript apply, DnD/float contract, and active-panel action enablement.

Deferred: persistence (VRS-193), Monitor/Editor Focus remapping (VRS-194), OS pop-outs (VRS-195), chrome polish (VRS-196).

### Follow-up on merge

Unblocked CI by keeping Node-only entitlement signing/resolver/memoryCache off the renderer-safe
`shared/entitlements` barrel and out of `shared/types` re-exports (pre-existing main build failure
pulling `node:crypto` into the Vite client bundle).
