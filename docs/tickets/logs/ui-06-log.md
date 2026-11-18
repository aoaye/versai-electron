# UI-06 Log — Make Output Preview & Live Monitors Responsive When Outputs Drawer Expands

## Design Review

- **Status:** Approved (2026-11-18)
- **Root Cause Identified:**
  - `OutputPreview.tsx:256-445` uses static `w-full max-w-[260px] aspect-video` stacked vertically inside `flex-1 overflow-y-auto min-h-0`. When `OutputManager` (`shrink-0`) expands its routing drawer at `OutputPreview.tsx:447`, the monitors stage shrinks vertically, clipping the monitors and forcing scrolling.
  - Widening `OutputPreviewColumn` does not switch `PREVIEW` and `LIVE` to side-by-side layout.
- **Blast Radius:**
  - New pure helper: `src/renderer/src/components/workspace/outputMonitorLayout.ts`
  - Modified: `src/renderer/src/components/workspace/OutputPreview.tsx`

## Implementation Review

- **Verdict:** **PASS** (2026-11-18)
- **Dimensions:** UX (PASS), Correctness (PASS), Edge cases (PASS), Performance (PASS), Testing (PASS), Architecture (PASS), Consistency (PASS).
- **Quality Gates:**
  - `npm run typecheck`: PASS (0 errors)
  - `npm run lint`: PASS (0 errors, 0 warnings)
  - `npx jest tests/unit/components/outputMonitorLayout.test.ts tests/unit/components/OutputPreview.test.tsx tests/unit/components/OutputPreviewColumn.test.tsx`: PASS (3 suites, 7 tests)

## Completion Summary

1. **Responsive Monitor Layout Helper (`src/renderer/src/components/workspace/outputMonitorLayout.ts`):** Added `computeOutputMonitorLayout` to calculate 16:9 `monitorWidth`/`monitorHeight` constrained by both available width and height, switching from `'stacked'` to `'side-by-side'` at `SIDE_BY_SIDE_MIN_WIDTH` (`440px`), clamping to `MIN_MONITOR_WIDTH` (`96px`), and accounting for extra preview header banners.
2. **`OutputPreview.tsx` Integration:** Attached a `ResizeObserver` to `stageRef` (`data-testid="output-monitors-stage"`) to resize `PREVIEW` and `LIVE` monitors smoothly when `OutputManager` expands or the column resizes, falling back to `w-full max-w-[260px] aspect-video` when dimensions are `< 2px`.
3. **Tests:** Added `tests/unit/components/outputMonitorLayout.test.ts` and `tests/unit/components/OutputPreview.test.tsx`.
