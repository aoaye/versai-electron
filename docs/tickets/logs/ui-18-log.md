# UI-18 Log — Normalize Library Tabs & Improve Bible Book 2-Column Breakpoint

## Design Review

- **Status:** Approved (2026-11-22, Reviewer `cabf8b4a-bc16-444e-ab77-89e5c0f7137f`)
- **Blast Radius:**
  - `src/renderer/src/components/ui/Tabs.tsx` — add `size?: 'sm' | 'md'` (default `'md'`) and optional `'data-testid'` / `'aria-label'` on `TabItem`.
  - `src/renderer/src/components/workspace/SongLibraryBrowser.tsx` — replace bespoke `Songs` / `Scriptures` `<Button>` pair with `<Tabs size="sm" variant="underline" ... />` using standardized `text-xs font-semibold` typography and Radix tab semantics.
  - `src/renderer/src/components/workspace/scripturePickerDensity.ts` — add `BOOK_TWO_COLUMN_MIN_PX = 96` and `getBookColumns(bookRailWidthPx)`, and update `getBookLabelMode` to support per-column width (`columns = 1`).
  - `src/renderer/src/components/workspace/ScriptureLibraryBrowser.tsx` — use `getBookColumns(effectiveBookWidth)` and `getBookLabelMode(effectiveBookWidth, bookColumns)` so default 120px rail renders 2 columns of abbreviated book chips and collapses to 1 column below `96px`.
  - Tests: `tests/unit/scripturePickerDensity.test.ts`, `tests/unit/components/ScriptureLibraryBrowser.responsive.test.tsx`, `tests/unit/songLibraryBrowser.test.tsx`.
- **Key Decisions:**
  1. Reuse `<Tabs>` (`@radix-ui/react-tabs`) with `size="sm"` (`text-xs font-semibold`) rather than keeping a one-off `<Button>` pair in `SongLibraryBrowser.tsx`.
  2. Centralize `BOOK_TWO_COLUMN_MIN_PX = 96` and `getBookColumns` in `scripturePickerDensity.ts`, and evaluate `getBookLabelMode` against per-column width (`Math.floor(effectiveBookWidth / bookColumns)`) so 2-column mode at 120px cleanly displays abbreviated labels (`Gen`) instead of truncated full names.
- **Test Plan:**
  - `tests/unit/scripturePickerDensity.test.ts`
  - `tests/unit/components/ScriptureLibraryBrowser.responsive.test.tsx`
  - `tests/unit/songLibraryBrowser.test.tsx`

## Implementation Review

- **Verdict:** PASS (2026-11-22, Independent Reviewer `675563af-2a1e-47f4-b010-ff6f69eb125d`)
- **Dimensions:** UX (PASS), Correctness (PASS), Edge cases (PASS), Performance (PASS), Testing (PASS), Architecture (PASS), Consistency (PASS)
- **Verification:**
  - `npm run typecheck` — passed (0 errors)
  - `npx eslint` on all 7 touched files — passed (0 errors, 0 warnings)
  - `npx jest tests/unit/scripturePickerDensity.test.ts tests/unit/components/ScriptureLibraryBrowser.responsive.test.tsx tests/unit/songLibraryBrowser.test.tsx` — 3/3 suites, 17/17 tests passed

## Completion Summary

- Extended `src/renderer/src/components/ui/Tabs.tsx` with `size?: 'sm' | 'md'` (default `'md'`) and optional `data-testid` / `aria-label` forwarding on `TabItem`.
- Replaced the bespoke `Songs` / `Scriptures` `<Button>` pair in `src/renderer/src/components/workspace/SongLibraryBrowser.tsx` with `<Tabs size="sm" variant="underline" ... />` using standardized `text-xs font-semibold` typography and Radix tab semantics while remaining non-dockable.
- Added `BOOK_TWO_COLUMN_MIN_PX = 96`, `getBookColumns`, and per-column `getBookLabelMode(bookRailWidthPx, columns)` in `src/renderer/src/components/workspace/scripturePickerDensity.ts`, and wired them into `src/renderer/src/components/workspace/ScriptureLibraryBrowser.tsx` so standard sidebar widths render 2 columns of abbreviated Bible book chips and collapse to 1 column below `96px`.
- Updated `tests/unit/scripturePickerDensity.test.ts`, `tests/unit/components/ScriptureLibraryBrowser.responsive.test.tsx`, and `tests/unit/songLibraryBrowser.test.tsx`.
