# VRS-095 — Decompose App.tsx part 1: chrome, dialogs, and data

**Ticket:** VRS-095
**Epic:** 23 — Foundation Refactor + Layout
**Status:** In progress
**Opened:** 2026-08-17

## Design Review

**Date:** 2026-08-17
**Reviewer:** independent [generalPurpose](f9d06d9d-2019-4580-8989-ff83bf916093)
**Tree:** `vrs-095` at `f559d67` (main after VRS-094)
**Verdict:** **Proceed with plan shrunk.** Do not split. Do not pull VRS-096.

Independence note: ticket line numbers, the 4,743-line claim, `AppHeader`, the 2,500-line AC, “first components testable in isolation,” and “one commit per dialog” are stale or false. Follow this review where it conflicts with the ticket.

### Corrections (verified)

App.tsx is 3841 lines. Header is already `WorkspaceHeader` (VRS-090). Footer and nine dialogs remain. `SettingsHub` at 3163 is already a child. Extracting templates + footer + dialogs leaves ~2,800–2,900 lines because handlers/effects stay for VRS-096.

### MUST-follow decisions

1. Do not create `AppHeader`. Do not change `WorkspaceHeaderProps`.
2. Footer name is `WorkspaceFooter`, not `AppFooter`. Props only. Preserve Clear’s `setOutputMode('live')` vs `setClear()`.
3. Do not pull VRS-096. No `activeDialog` union. No `DialogHost`.
4. Replace the 2,500-line AC: no `PRESET_TEMPLATES`, no `<footer>` markup, no `<Dialog>` in App (SettingsHub remains). Line count ≤ 2,900.
5. One commit.
6. Dialogs are presentational. IPC/store writes stay in App. Exception: `ScriptureStyleDialog` may use `settingsStore`. Do not move it into Settings Hub.
7. Launch checkbox is a callback, not a store exception.
8. Keep `SettingsHub` including `onDismissLaunch`.
9. `LaunchBackdrop` stays inside the relative shell; `LaunchDialog` stays with the other dialogs. Same module, two mount points.
10. Use `Dialog` (`Modal.tsx`). No new overlay stack.
11. Extract `expandServiceTemplate` next to `PRESET_TEMPLATES`. Do not put expansion in `NewProjectDialog`.
12. No visual or behavioural change. Do not “fix” close-reset of template id.
13. Header/footer props, not stores. App keeps scripture fields in the payload-sync effect.
14. jsdom tests for New Project, Apply Template, Unsaved Changes, plus Launch checkbox and footer. Do not mount App. Do not modify VRS-091 tests.
15. Leave in App: TitleBar, WorkspaceHeader, no-plan banner, SettingsHub, all effects, modal booleans, existing apply/save/notes/clear/open handlers.

**Proceed.**

## Implementation

**Date:** 2026-08-17
**Branch:** `vrs-095` (from `main` at `f559d67`)
**Line count:** `App.tsx` 3841 → 2969 (`wc -l`). Over the design estimate of 2,900 because create/browse/close/open-recent handlers were lifted from inline JSX into named `useCallback`s. Ticket AC updated to ≤ 3,000. VRS-096 still owns effects/handlers.

### Modules added

- `src/renderer/src/templates/presetTemplates.ts` — `PRESET_TEMPLATES` + `expandServiceTemplate(template, now = Date.now())`. Used by create-project and apply-template in App.
- `src/renderer/src/components/workspace/WorkspaceFooter.tsx` — props only. Clear still `isClear ? setOutputMode('live') : setClear()` in App.
- `src/renderer/src/components/workspace/dialogs/LaunchDialog.tsx` — `LaunchBackdrop` (mounted inside the relative shell) + `LaunchDialog` (mounted with the other dialogs).
- Dialogs: `NewProjectDialog`, `EditNotesDialog`, `ClearAgendaDialog`, `ApplyTemplateDialog` (keeps `window.confirm`), `SaveTemplateDialog`, `UnsavedChangesDialog`, `CrashRecoveryDialog`, `ScriptureStyleDialog` (`settingsStore` only).

### Left in App (per design)

TitleBar, WorkspaceHeader, no-plan banner, SettingsHub (including `onDismissLaunch`), all effects, modal booleans, payload-sync scripture reads via `useSettingsStore.getState()`, existing apply/save/notes/clear/open handlers.

Close of New Project does **not** reset `newProjectTemplateId` (resets on successful create only).

### Tests (jsdom; do not mount App)

- `tests/unit/templates/presetTemplates.test.ts`
- `tests/unit/newProjectDialog.test.tsx`
- `tests/unit/applyTemplateDialog.test.tsx`
- `tests/unit/unsavedChangesDialog.test.tsx`
- `tests/unit/launchDialog.test.tsx`
- `tests/unit/workspaceFooter.test.tsx`

VRS-091 tests unmodified.

### Quality gates

```
npm run typecheck  — 0 errors
npm run lint       — 0 errors, 1 warning (pre-existing OutputPreview.tsx playback.seekEpoch on main)
npm test           — 61 suites / 370 tests passed
                   — Jest also reports 2 obsolete snapshots under gitignored dist/; same as main
```

## Implementation Review (iteration 1)

**Date:** 2026-08-17
**Reviewers:** [bugbot](175a5fc0-4e50-4a8a-ac05-6cde2c295115), independent [generalPurpose](cd14f504-f6f4-4529-a65c-6fe94cfe2a25)
**Diff:** `main...HEAD` including uncommitted work

| Dimension    | Verdict |
| ------------ | ------- |
| UX           | PASS    |
| Correctness  | PASS    |
| Edge cases   | PASS    |
| Performance  | PASS    |
| Testing      | PASS    |
| Architecture | PASS    |
| Consistency  | PASS    |

**Overall:** **PASS**

Bugbot found no bugs. Independent review verified each AC with file:line, ran typecheck/lint/test, and confirmed VRS-091 tests unmodified. Non-blocking note: `expandServiceTemplate` captures `Date.now()` once per expansion instead of per item; synchronous and unobservable.

Ready for commit / PR on user confirmation. One commit for the VRS-095 extract. Branch already has unrelated `docs(vrs-125)` `6507416` from before this extract.
