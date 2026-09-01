# VRS-191 — Establish the Dockview workspace foundation

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — Dockview shell + typed singleton registry (6 panels including Live transcript); no docking UX / persistence yet.

### Blast radius

`App.tsx` workspace composition, new `workspacePanels` registry, Dockview shell + theme adapter; keep `WorkspaceLayout` / `LeftPanelStack` until VRS-197; keep `panelStates` until VRS-193.

### YAGNI

No freeform docking (VRS-192), no Dockview JSON persistence (VRS-193), no delete of legacy layout (VRS-197).

### AC note

Ticket proposal mentions Live transcript on the left; registry includes it as a sixth ID.

### Test plan

Registry unit tests; later shell mount + singleton + error-boundary component tests.

## Implementation notes

- Added `dockview-react`, VersAI theme CSS variables, typed `workspacePanels` registry (6 singletons).
- `DockviewWorkspace` hosts App panel content; DnD/floating disabled; tabs hide close.
- `buildDefaultDockviewLayout` places left stack / center editor / right preview / bottom media.
- Legacy `WorkspaceLayout` / `LeftPanelStack` files remain for VRS-197 cleanup; unused by App.
- `panelStates` header toggles remain until VRS-193 maps them onto Dockview.
- Live transcript respects `liveTranscriptVisible` + `defaultCollapsed` via `setSize`.
- Monitor / Editor Focus disabled until VRS-194 (no dead affordances).

## Implementation Review

### Iteration 1 — CHANGES_REQUIRED

Live transcript collapse, dead Monitor/Focus controls, media span, test coverage.

### Iteration 2 — fixes applied

setSize for collapsed/hidden transcript; header controls disabled; media added under editor/preview band; tests assert all 6 panels + collapse sizing.

### Iteration 3 — PASS

Independent re-check of collapse sizing, disabled Monitor/Focus, six-panel tests, gates: **PASS**.

## Completion summary

Established Dockview as the operator workspace host (VRS-191):

- Added `dockview-react` with VersAI theme tokens and typed singleton registry (6 panels including Live transcript).
- `DockviewWorkspace` replaces `WorkspaceLayout` / `LeftPanelStack` in `App.tsx`; feature hosts and error boundaries unchanged.
- Default layout: left stack, center editor, right preview, bottom media; DnD/floating off; no Dockview persistence.
- Live transcript honors visibility + default collapsed height; Monitor/Editor Focus deferred to VRS-194.
- Legacy layout files retained for VRS-197 cleanup.

Quality gates: typecheck, lint, workspace/dockview unit tests green; full suite run at close.
