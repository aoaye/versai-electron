# UI-14 Log — Unify Service Split Button, Recording Sub-Control & Warning Banner Contrast

## Design Review

- **Status:** Approved (2026-11-22, Reviewer `7272dc6d-0dd6-4dfa-a950-4026153497d3`)
- **Blast Radius:**
  - `src/renderer/src/components/workspace/WorkspaceHeader.tsx` (remove standalone `AI` / `Record` tab, replace `service-lifecycle-group` with `SplitButton`, integrate `Record Audio` / `Stop Recording` + `Production Preflight` (no `…`) into Service menu and overflow menu, unify single `REC` indicator inside service pill, migrate `serviceFallbackNotice` and `entitlementRunDeferredNotice` onto `<Banner>` and remove stacked `recording-active-banner`)
  - `src/renderer/src/App.tsx` (migrate `!activeProject` `No Active Plan` banner onto `<Banner variant="warning">`)
  - `tests/unit/workspaceHeader.test.tsx` (update `AI` tab + `Production Preflight` assertions; add idle/active+recording/interrupted/overflow tests)
- **Key Decisions:**
  1. Reuse `<SplitButton>` and `<Banner>` from `UI-22` (`src/renderer/src/components/ui/`) instead of inline pill/banner markup.
  2. Expose `Record Audio` / `Stop Recording` inside both the `SplitButton` dropdown and the `< 1040px` `overflowMenu` (removing the old `start-recording` / `stop-recording` exclusions).
  3. Remove the stacked red `recording-active-banner` and duplicate `REC` badge so active recording displays one cohesive `REC` indicator inside `service-lifecycle-group`.
- **Test Plan:**
  - `tests/unit/workspaceHeader.test.tsx`

## Implementation Review

- **Verdict:** PASS (2026-11-22, Independent Reviewer `00e31d01-c7df-4bc5-b543-d9557dc5db2a`)
- **Dimensions:** UX (PASS), Correctness (PASS), Edge cases (PASS), Performance (PASS), Testing (PASS), Architecture (PASS), Consistency (PASS)
- **Verification:**
  - `npm run typecheck` — passed (0 errors)
  - `npx eslint src/renderer/src/components/workspace/WorkspaceHeader.tsx src/renderer/src/App.tsx tests/unit/workspaceHeader.test.tsx` — passed (0 errors, 1 pre-existing warning in `App.tsx:903`)
  - `npx jest tests/unit/workspaceHeader.test.tsx` — 11/11 passed

## Completion Summary

- Replaced the separate `Start Service` and `Service ▾` controls in `src/renderer/src/components/workspace/WorkspaceHeader.tsx` with `<SplitButton>` (`Start Service` / `End Service` + unified `▾` menu).
- Removed the standalone `AI` toolbar category (`aiControls`) and integrated `Record Audio` / `Stop Recording` alongside `Production Preflight` (without trailing `…`), `Open Service Review`, and `Open Archive` into `serviceMenuItems`, shared with the `< 1040px` `overflowMenu`.
- Removed the stacked red `recording-active-banner` and duplicate `REC` badge so active recording displays a single unified `service-recording-indicator` inside the service pill.
- Migrated `serviceFallbackNotice`, `entitlementRunDeferredNotice` (`WorkspaceHeader.tsx`), and the `!activeProject` `No Active Plan` banner (`src/renderer/src/App.tsx`) onto the shared `<Banner>` primitive with light-mode-safe warning contrast (`--banner-warning-*`) and consistent `Button` `size="xs"` hierarchy.
- Updated `tests/unit/workspaceHeader.test.tsx` to cover category omission, unified `SplitButton` + `Record Audio` / `Stop Recording`, absence of stacked banners/duplicate `REC`, and narrow-width overflow menu access.
