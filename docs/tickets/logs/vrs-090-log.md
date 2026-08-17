# VRS-090 — Fix workspace shrink behaviour and set window minimums

**Ticket:** VRS-090
**Epic:** 23 — Foundation Refactor + Layout
**Status:** In progress
**Opened:** 2026-08-17

## Design Review

**Date:** 2026-08-17
**Reviewer:** independent generalPurpose (did not author the ticket)
**Verdict:** **Proceed as scoped**, with the corrections and MUST-follow decisions below. Do not split. Do not pull VRS-101.

Independence note: several ticket line numbers and one width claim are wrong. Implementation follows the verified facts here where they conflict with the ticket text.

### Blast radius

Production: `WorkspaceLayout.tsx` (min-h-0/min-w-0 on overflow children; `shrink-0` on 320/300/260 wrappers; keep toggle offsets at 320/300); `App.tsx` header/main/footer/no-plan banner; new `WorkspaceHeader.tsx`, `useElementWidth.ts`, `headerDensity.ts`; `GlobalSearchBar.tsx` collapsed mode; `MediaBrowser.tsx` root 1115 and scroller 1270; `LeftPanelStack.tsx`; `ServiceFlow.tsx` list scroller; `TitleBar.tsx` overflow only; `windowManager.ts` min size + clamp; `store.ts` defaults only if the floor exceeds 1024×768; new `src/shared/windowBounds.ts`.

Callers: `WorkspaceLayout` / `GlobalSearchBar` / `TitleBar` only from `App.tsx`. `Dropdown` reused for overflow (ServiceFlow, SongLibraryBrowser already use it). `getStoredWindowState` stays unclamped; clamp lives in `createMainWindow`. `WorkspaceLayoutProps` and `WindowState` do not change.

Out of blast radius: VRS-101 resizable panes / container queries / SplitPane / PanelStates; VRS-097 output windows; Song editor `sm:`/`md:` grid.

### Duplication check

Fill the existing flex shrink chain; do not invent a layout primitive. Extract `useElementWidth` rather than a second ResizeObserver in App. Overflow menu = existing `Dropdown`. Window min/clamp does not exist yet. Header density is new and must key off header `clientWidth`, not viewport breakpoints.

### Interface proposal

- `src/shared/windowBounds.ts` — `MAIN_WINDOW_MIN_WIDTH`, `MAIN_WINDOW_MIN_HEIGHT`, `clampWindowState`
- `src/renderer/src/hooks/useElementWidth.ts` — `useElementWidth(ref): number`
- `src/renderer/src/components/workspace/headerDensity.ts` — `headerDensityFromWidth`, named header-width thresholds
- `GlobalSearchBarProps.collapsed?: boolean` — additive; default keeps today’s field
- `WorkspaceLayout` internal `LEFT_PANEL_WIDTH_PX` / `RIGHT_PANEL_WIDTH_PX` / `BOTTOM_PANEL_HEIGHT_PX` for box + toggle offsets

### Edge cases

Fixed 320/300 columns already shrink (flex default); `shrink-0` required or toggles detach. LeftPanelStack `min-h-[150px]` × 2 plus chrome informs height floor. No-plan banner and footer overflow before the header at some widths. Timer `w-[180px]` is absolute and does not consume flex width. Ctrl+F / Ctrl+K must still focus collapsed search. Stored sizes below the floor clamp on restore; `isMaximized` preserved; do not clamp `x`/`y`. Linux WMs may ignore min size — e2e asserts at actual size. Drop Playwright 850 if it is below the documented min. First-paint width 0 must not flash overlapping controls. Icon-only needs `title` + `aria-label`. `w-screen` on the root can exceed `clientWidth` by a scrollbar gutter — switch to `w-full` if needed.

### Test plan

- **Unit:** `clampWindowState`; `headerDensityFromWidth` stage order and boundaries (import production modules).
- **Component:** `WorkspaceHeader` per density stage; `GlobalSearchBar` collapsed; `WorkspaceLayout` class/`shrink-0` and toggle offsets 320/300. Do not mount `App.tsx`.
- **E2E:** edit `tests/e2e/workspace-viewport.test.ts` — delete `fixme`; matrix includes documented min + 1920×1080; drop 850 if below min; assert `scrollWidth <= clientWidth` at actual size. Re-run `window.test.ts`. Playwright stays out of CI.

### Corrections to the ticket

| Ticket claim                                   | Actual                                                                |
| ---------------------------------------------- | --------------------------------------------------------------------- |
| MediaBrowser root at 1141                      | Root is **1115**; scroller is **1270**                                |
| Header at App 3090                             | Header is **2835–3183**                                               |
| 180px timer in the flex row                    | Timer dropdown is **absolutely positioned**; flex cost is the trigger |
| Panels cannot shrink so 320/300 offsets hold   | False today — flex-shrink will narrow them                            |
| Add viewport harness if VRS-091 has not landed | **Landed** — this ticket edits that file                              |
| TitleBar omitted                               | In overflow budget, **not** in the four-step header order             |

### Decisions the implementer must follow

1. Density from the header element’s width. Forbidden: `sm:`/`md:` on that header, `matchMedia`, `innerWidth` as the density signal, container-query plugin.
2. Degradation order is sequential and cumulative. Overflow menu uses existing `Dropdown`. Search collapse reuses `GlobalSearchBar` + `searchInputRef` / Ctrl+F / Ctrl+K.
3. `clampWindowState` + `MAIN_WINDOW_MIN_*` in `src/shared/windowBounds.ts`, unit-tested, used by `createMainWindow` and e2e (no copied magic numbers). Store defaults ≥ the minimum.
4. Numeric floor by inspection after shrink-0 + header degradation. Do not pick 850 because VRS-091 used it.
5. Playwright: remove all `fixme`s; include documented min and 1920×1080; drop 850 if below min; assert at actual size; not in CI.
6. Collapse toggles stay hardcoded 320/300 (0 when collapsed). Add `shrink-0`. Internal constants only — VRS-101 replaces them.
7. TitleBar is overflow-only. Footer and no-plan banner get `min-w-0` truncate/wrap.
8. Extract `WorkspaceHeader` from App. Do not add ResizeObserver branching into App.
9. Do not change 320/300/260, do not make panes draggable, do not persist pane sizes, do not add container queries. Keep LeftPanelStack `min-h-[150px]` unless the window min cannot be satisfied.
10. Native `title` is the tooltip; icon-only also gets `aria-label`.

**Proceed.**

## Implementation

**Date:** 2026-08-17

Followed the design review. Floor is **1024×768** (`src/shared/windowBounds.ts`), matching the store default. 850 dropped from the Playwright matrix because it is below the min.

### Quality gates

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 errors; 1 pre-existing `OutputPreview.tsx` warning
- `npm test` — 53 suites / 346 tests; coverage ratchet raised to 28/20/19/28
- `npx playwright test tests/e2e/workspace-viewport.test.ts` — 2 passed (1024×768 and 1920×1080)
- `tests/e2e/window.test.ts` — still passed (viewport 850 restore path unchanged)

### Notes

- Panel widths/heights use internal constants + inline styles so Tailwind JIT is not required and toggle offsets cannot drift from 320/300.
- `LeftPanelStack` kept `min-h-[150px]`.
- TitleBar overflow-only (`min-w-0`, truncated wordmark). Footer/no-plan banner truncate. Root `w-screen` → `w-full`.
- Header density keys off `useElementWidth` on the workspace header. First-paint width 0 uses the compact stage.

## Implementation Review — iteration 1

**Date:** 2026-08-17  
**Reviewers:** independent [bugbot](de8683c7-0cfe-49f9-a048-74215c95943e) + [generalPurpose](34c3e9d5-0b7a-4f22-a62d-9aafda6d8cf4)  
**Overall verdict:** **CHANGES_REQUIRED**

1. Transition duration disappeared at overflow (always on at 1024 because 1040 > 1024) and was not in the overflow menu.
2. Header `overflow-hidden` clipped search/timer/overflow dropdowns.
3. Tests did not assert duration stay reachable or collapsed-search focus.

## Implementation — review fixes

**Date:** 2026-08-17

- Duration slider stays on the compact path (not gated by `overflowMenu`).
- Removed `overflow-hidden` from the workspace header root.
- Header tests cover 1280 / 1139 / 1024; collapsed search asserts focus.

## Implementation Review — iteration 2

**Date:** 2026-08-17
**Reviewers:** independent [bugbot](0c96f79a-507f-4b46-827a-87b19bb3f349) + [generalPurpose](175be146-629c-4a5d-aa51-f29f1c23604d)
**Overall verdict:** **CHANGES_REQUIRED**

1. `body` / `#root` still used the electron-vite centering flex layout, so shrinking 1920→1024 left the shell at ~1400px and density never degraded (`scrollWidth 1212 > clientWidth 1024`).
2. TitleBar left cluster `overflow-hidden` clipped File/Edit menus.
3. Center header `overflow-hidden` clipped New Song / Import / Style Settings; they were not in the overflow menu.
4. Viewport e2e shared userDataDir and never resized down from 1920.

## Implementation — review fixes (iteration 2)

**Date:** 2026-08-17

- `html`/`body`/`#root` fill the viewport with `min-width: 0`; App shell adds `min-w-0`.
- TitleBar menus are no longer clipped; wordmark truncates instead.
- Compact header puts library actions in the existing overflow `Dropdown`.
- Viewport e2e isolates `userDataDir`, waits for the renderer size, and asserts the 1920→min shrink path plus File menu visibility.

### Quality gates (after iteration 2 fixes)

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 errors; 1 pre-existing `OutputPreview.tsx` warning
- `npm test` — 53 suites / 348 tests
- `npx playwright test tests/e2e/workspace-viewport.test.ts tests/e2e/window.test.ts` — 4 passed, including shrink 1920→1024

## Implementation Review — iteration 3

**Date:** 2026-08-17
**Reviewers:** independent [bugbot](c8b9bc73-10ff-4345-92fb-bcd798bbab4d) (no bugs) + [generalPurpose](dbd709aa-28af-4eee-bbc3-265c653af4e8)
**Overall verdict:** **PASS**

All seven dimensions PASS. Reviewer-executed gates: typecheck 0 errors; lint 0 errors (pre-existing `OutputPreview.tsx` warning); Jest 53/348; Playwright viewport + window 4 passed. Independent Electron reproduction: 1920→1024 header `clientWidth` tracks the viewport and `scrollWidth === clientWidth`; `setSize(800,600)` stays 1024×768.

No required fixes. Ready for commit / PR.

## Completion

**Date:** 2026-08-17
**Merged:** https://github.com/aoaye/versai-electron/pull/22 (`c9f393c`)

Window floor 1024×768, flex shrink chain, and header density from header width landed as designed after three review iterations. Branch `vrs-090` deleted after merge.
