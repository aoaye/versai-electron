### CLN-21 — Codebase-Wide Audit of Parallel & Duplicated Feature Engines

**Epic:** Consolidation & Clean-up (Wave 6 — Post-UI Audit)
**Status:** Not started
**Blocked by:** CLN-18, CLN-19, CLN-20
**Blocks:** None

<!-- Do not create docs/tickets/logs/cln-21-log.md while Status is Not started.
Create it when design review begins and the ticket moves to In progress. -->

## Background

Hands-on testing uncovered multiple places where two features that should operate identically under the hood were implemented as separate parallel engines (for example: Slide vs. Scripture navigation, Agenda vs. Media Browser file imports, Preview vs. Live video playback controls, and Start Service vs. Record). These were only the examples discovered during a single walkthrough — additional parallel implementations may still exist across the codebase.

## Proposal

- Perform a systematic codebase-wide audit across `src/renderer/src/` and `src/main/` to catalog every remaining pair of parallel/duplicated subsystems (e.g., duplicate keyboard shortcut handlers, search/filter engines, media/file loaders, context menus, output sync paths, undo/redo stacks, or drag-and-drop handlers).
- Unify small, low-risk duplications directly in this ticket with regression tests, and draft well-scoped follow-up `CLN` tickets for any larger subsystems that warrant dedicated work.

## Implementation plan

1. Run a structured subsystem audit across renderer stores, hooks, workspace panes, and main-process IPC/services.
2. Produce an audit matrix in `docs/tickets/logs/cln-21-log.md` listing each area checked, whether it is already unified or duplicated, and its disposition (unified in `CLN-21` vs. split to a dedicated ticket).
3. Consolidate the small/medium duplicated paths uncovered and verify behavior with unit tests.

## References

- `CLN-16` — Live/Preview media playback & audio ownership.
- `CLN-18` — Slide & Scripture navigation unification.
- `CLN-19` — Agenda & Media Browser file ingestion unification.
- `CLN-20` — Service Session & Audio Recording lifecycle unification.

## Acceptance criteria

- [ ] A complete subsystem audit matrix is documented in `docs/tickets/logs/cln-21-log.md` covering navigation, file import/export, search, playback, shortcuts, drag-and-drop, and output sync.
- [ ] Every small/medium duplication identified is unified onto a single shared module/hook with tests; any large duplication has a scoped follow-up ticket filed in `docs/tickets/cleanup/`.
- [ ] `npm run typecheck`, `npm run lint`, and `npm test` pass for all modified areas.

## Out of scope

- Purely visual/CSS styling mismatches → owned by `UI-12` through `UI-21`.
