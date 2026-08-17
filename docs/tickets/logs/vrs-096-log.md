# VRS-096 — Decompose App.tsx part 2: extract behavioural hooks

**Ticket:** VRS-096
**Epic:** 23 — Foundation Refactor + Layout
**Status:** In progress
**Opened:** 2026-08-17

## Design Review

**Date:** 2026-08-17
**Reviewer:** independent [generalPurpose](663f08a4-d59b-4dfe-a896-07acb4e4d1be)
**Tree:** `vrs-096` at `4a23d33` (main after VRS-095)
**Verdict:** **Proceed with plan shrunk.** Do not split the seven hook extracts. Do not pull VRS-097, VRS-099, VRS-102, VRS-088, or SplitPane/VRS-101.

Independence note: ticket line numbers, the 2,500-line claim, “three near-identical payloads” still built in App, “nine modal-open booleans”, `App.tsx` under 800 lines, “no `useEffect` other than trivial composition”, plan step 7’s “dialog host”, and “boot/keyboard covered by existing tests” are stale or false.

### MUST-follow

1. Line numbers are all pre-VRS-095. Current `App.tsx` is **2969 lines**. Use current ranges, not the ticket table.
2. There are **13 `useEffect`s**. Leave **exactly one** in App: the agenda→preview bridge at **2213–2224** (VRS-099). Do not extract it. Do not rewrite the AC as “zero effects”.
3. Drop the 800-line AC. Honest post-096 size: **~2,300–2,400 lines**. VRS-096 does not own handlers or workspace JSX.
4. Drop “shared payload base / field lists not independently repeated” as new work. `useOutputPayloadSync` must call existing `outputPayloads.ts` builders. Do not change payload field sets (VRS-097).
5. Do not create `DialogHost`. Keep the nine dialogs + `SettingsHub` as they are.
6. Defer `activeDialog` union. Visibility is 10 sources, not 9 booleans; callback-bearing dialogs and stacking Settings/Launch/New Project would change behaviour.
7. `useMenuAction` is unused. App uses one `onMenuAction` switch. Do not subscribe N times.
8. `useOutputPayloadSync` is on the live path. Preserve: `[]` deps, `getState()` inside the sync fn, **five** store subscriptions (including `useServiceFlowStore`), **initial `syncAudience()`**, dispose all five, `currentTime: new Date()` per tick. Optional chaining on `stage`/`stream` send.
9. Do not fold go-live into `goLive()`. Keyboard already calls `presentPreview()`.
10. VRS-102 owns scoping. Extract the current global handler only. Keep `isTyping()`, the search-`Escape` special case, and pre-gate save/search/clear/blackout/logo order. Do not create `src/renderer/src/keyboard/`.
11. Put `activeProjectRef` in `useAutosaveSession`, not `useAppBoot`.
12. Colocate domain hooks; generic ones in `hooks/`. Do not dump everything in `hooks/` and do not invent `keyboard/`.
13. One commit. Implement payload-sync first inside the work, not as a second ticket.
14. Do not modify VRS-091 tests. Do not mount `App`. New tests import production modules. Existing crash/restore/autosave/startup/keyboard/openEnabled tests passing unmodified is necessary, not sufficient.
15. Do not “fix” incidental issues while extracting: unused `setLiveOutputText` in keyboard deps, `SettingsHub`’s result-less `getScreens`, module-level `deferredOutputsScheduled` with no idle-callback cancel.

**Proceed.**

## Implementation

**Date:** 2026-08-17
**Branch:** `vrs-096`
**Line count:** `App.tsx` 2969 → 2375 (`wc -l`). One remaining `useEffect`: agenda→preview bridge.

### Hooks added

- `src/renderer/src/outputs/useOutputPayloadSync.ts`
- `src/renderer/src/outputs/useDisplayHotplug.ts`
- `src/renderer/src/autosave/useAutosaveSession.ts`
- `src/renderer/src/boot/useAppBoot.ts` (includes `scheduleDeferredEnabledOutputs`)
- `src/renderer/src/hooks/useGlobalKeyboardShortcuts.ts` (`handleGlobalKeyDown` exported)
- `src/renderer/src/hooks/useAppMenuActions.ts` (one `onMenuAction` subscription)
- `src/renderer/src/hooks/useUnsavedChangesGuard.ts`

Did not re-export the autosave hook from `autosave/index.ts` — that barrel is imported by node tests and would pull `window` via stores.

### Tests

- `tests/unit/outputs/useOutputPayloadSync.test.tsx`
- `tests/unit/outputs/useDisplayHotplug.test.tsx`
- `tests/unit/autosave/useAutosaveSession.test.tsx`
- `tests/unit/boot/useAppBoot.test.tsx`
- `tests/unit/hooks/useGlobalKeyboardShortcuts.test.tsx`
- `tests/unit/hooks/useAppMenuActions.test.tsx`
- `tests/unit/hooks/useUnsavedChangesGuard.test.tsx`

### Quality gates

```
npm run typecheck  — 0 errors
npm run lint       — 0 errors, 1 warning (pre-existing OutputPreview.tsx playback.seekEpoch)
npm test           — 68 suites / 382 tests passed
                   — Jest also reports 2 obsolete snapshots under gitignored dist/; same as main
```

## Implementation Review (iteration 1)

**Date:** 2026-08-17
**Reviewers:** [bugbot](5f18fb85-0d24-49a7-80ce-890813dfbdc1), independent [generalPurpose](62cf6680-ce31-4ee7-b5ac-dfcfe2660e66)
**Diff:** uncommitted VRS-096 work vs `main`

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

Bugbot found no bugs. Independent review verified each AC with file:line, ran typecheck/lint/test, confirmed exactly one remaining `useEffect` (agenda→preview bridge), five payload-sync subscriptions, and unmodified VRS-091 tests.

Ready for commit / PR on user confirmation. One commit for the VRS-096 extract.
