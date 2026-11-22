# UI-16 Log — Redesign Countdown Timer Popover & Polish Top Toolbar Pill Transitions, SplitButton & Hover Shapes

## Design Review

- **Status:** Approved (2026-11-22, Reviewer `92c44fb4-82fd-445e-a341-1cdd79df4938`)
- **Blast Radius:**
  - New: `src/renderer/src/components/workspace/CountdownTimerPopover.tsx`
  - Modify: `src/renderer/src/components/ui/SplitButton.tsx` (fix pill height/border alignment, `Dropdown` inline-flex wrapper, full-height divider, end-cap rounding)
  - Modify: `src/renderer/src/components/ui/ToolbarGroup.tsx` (concentric `[&>button]:rounded-pill` for direct toolbar buttons)
  - Modify: `src/renderer/src/components/workspace/WorkspaceHeader.tsx` (wire `<CountdownTimerPopover />`, add `rounded-pill` to `viewControls` buttons, wrap contextual middle in Framer Motion `layout` container honoring `useReducedMotion()` with `overflow-visible`)
  - Modify: `src/renderer/src/components/workspace/WorkspaceLayoutsMenu.tsx` & `WorkspacePanelsMenu.tsx` (add `rounded-pill` to trigger buttons)
  - Tests: new `tests/unit/components/CountdownTimerPopover.test.tsx`; update `tests/unit/components/SplitButton.test.tsx`, `tests/unit/components/ToolbarGroup.test.tsx`, `tests/unit/workspaceHeader.test.tsx`
- **Key Decisions:**
  1. Pass `className="inline-flex h-full"` to `<Dropdown>` inside `SplitButton` and use `items-stretch` + explicit height (`h-6` / `h-8` / `h-9`) + `rounded-l-pill` / `rounded-r-pill` + full-height `self-stretch` divider to eliminate the inline-block baseline step.
  2. Scope `ToolbarGroup`'s pill rounding to direct child buttons (`[&>button]:rounded-pill`) and add `rounded-pill` explicitly to dropdown/popover trigger buttons so nested popover buttons are not affected.
  3. Use Framer Motion `<motion.div layout>` + keyed entrance `<motion.div key={toolbarCategory}>` without `<AnimatePresence>` exit hold and with `overflow-visible` so `CountdownTimerPopover` is never clipped and Jest synchronous category-switch tests remain deterministic.
- **Test Plan:**
  - `tests/unit/components/CountdownTimerPopover.test.tsx`
  - `tests/unit/components/SplitButton.test.tsx`
  - `tests/unit/components/ToolbarGroup.test.tsx`
  - `tests/unit/workspaceHeader.test.tsx`
  - `tests/unit/workspaceLayoutsMenu.test.tsx`
  - `tests/unit/workspacePanelsMenu.test.tsx`

## Implementation Review

### Iteration 1 — CHANGES_REQUIRED (2026-11-22, Independent Reviewer `0ba7afd8-ed40-4a3b-af53-c8507cee94e9`)
- **Findings addressed:**
  1. Replaced non-existent `text-banner-warning-text` class in `CountdownTimerPopover.tsx` with `text-banner-warning-fg`.
  2. Wired `countdownDurationSec` and `countdownState` end-to-end from `useStageTimerControls()` (`useStageRuntime.ts`) → `App.tsx` → `WorkspaceHeader.tsx` → `CountdownTimerPopover.tsx` so `Paused` state and progress bar persist accurately across tab switches.
  3. Switched Framer Motion wrappers in `WorkspaceHeader.tsx` to `layout="position"` (removing `layout` from the outer `flex-1` container) to eliminate horizontal `scaleX` text/icon squash during `Slides | Style | View` transitions.
  4. Added unit test coverage in `CountdownTimerPopover.test.tsx` for `Paused` badge warning styling and mid-countdown `aria-valuenow="50"` progress calculation.

### Iteration 2 — PASS (2026-11-22, Independent Reviewer `1d0e1b00-30fb-49ab-97c7-2b5a39fd09cd`)
- **Dimensions:** UX (PASS), Correctness (PASS), Edge cases (PASS), Performance (PASS), Testing (PASS), Architecture (PASS), Consistency (PASS)
- **Verification:**
  - `npm run typecheck` — passed (0 errors)
  - `npx eslint` on all 12 touched files — passed (0 errors, 1 pre-existing warning at `App.tsx:905`)
  - `npx jest` on all 6 targeted suites — 26/26 passed

## Completion Summary

- Extracted and redesigned the Countdown Timer into `src/renderer/src/components/workspace/CountdownTimerPopover.tsx` on the standardized `Popover` chrome, featuring a live tabular digital readout, status badge (`Ready`/`Running`/`Paused`/`Overtime`), clamped progress bar, pill-chip presets (with built-in `5m`/`10m` protection and inline delete for custom presets), custom `MM:SS` entry (`Start`/`Save`), and a 2-column transport bar (`Pause`/`Resume`, `−30s`/`+30s`, `Reset`/`Clear`).
- Wired `countdownDurationSec` and `countdownState` from `useStageTimerControls()` (`useStageRuntime.ts`) through `App.tsx` and `WorkspaceHeader.tsx` into `CountdownTimerPopover`.
- Fixed `SplitButton.tsx` pill height, border, full-height divider (`self-stretch`), end-cap rounding (`rounded-l-pill` / `rounded-r-pill`), and `Dropdown` wrapper alignment (`inline-flex h-full items-stretch`).
- Added concentric `rounded-pill` hover/active geometry on `ToolbarGroup` (`[&>button]:rounded-pill`) and toolbar triggers in `WorkspaceHeader.tsx`, `WorkspaceLayoutsMenu.tsx`, `WorkspacePanelsMenu.tsx`, and `CountdownTimerPopover.tsx`.
- Added smooth Framer Motion `layout="position"` + keyed reveal transitions for the `Slides | Style | View` contextual toolbar in `WorkspaceHeader.tsx` while honoring `useReducedMotion()` and preserving `overflow-visible` for popovers.
- Added `tests/unit/components/CountdownTimerPopover.test.tsx` and expanded `SplitButton.test.tsx`, `ToolbarGroup.test.tsx`, and `workspaceHeader.test.tsx` (26/26 tests passing).
