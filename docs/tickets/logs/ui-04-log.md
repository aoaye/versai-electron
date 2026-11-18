# UI-04 Log — Make Scripture Explorer Width-Responsive with Adaptive Columns & Abbreviated Books

## Design Review

- **Status:** Approved (2026-11-18)
- **Root Cause Identified:**
  - `ScriptureLibraryBrowser.tsx:617-735` gives `scripture-lookup-books` `flex-1 min-w-0` with full `b.bookName`, squeezing `chapters` and `verses` into fixed `railWidthPx` columns without drag-resizing or abbreviation fallback.
  - `TranslationPicker.tsx:23-90` stacks up to 3 vertical rows (primary pills, secondary pills, full translation name subtitle), consuming vertical space above the lookup rails.
- **Blast Radius:**
  - `src/renderer/src/components/workspace/scripturePickerDensity.ts`
  - `src/renderer/src/components/workspace/ScriptureLibraryBrowser.tsx`
  - `src/renderer/src/components/workspace/TranslationPicker.tsx`

## Implementation Review

- **Verdict:** **PASS** (2026-11-18)
- **Dimensions:** UX (PASS), Correctness (PASS), Edge cases (PASS), Performance (PASS), Testing (PASS), Architecture (PASS), Consistency (PASS).
- **Quality Gates:**
  - `npm run typecheck`: PASS (0 errors)
  - `npm run lint`: PASS (0 errors)
  - `npx jest tests/unit/scripturePickerDensity.test.ts tests/unit/components/ScriptureLibraryBrowser.responsive.test.tsx`: PASS (2 suites, 11/11 tests)

## Completion Summary

1. **`scripturePickerDensity.ts`:** Added `clampBookRailWidth`, `getBookLabelMode`, `formatBookRailLabel`, and `getAdaptiveChipColumns` (`1 | 2 | 3` columns) with bounds reserving space for both numeric rails.
2. **`ScriptureLibraryBrowser.tsx`:** Added a pointer- and keyboard-resizable `role="separator"` divider (`data-testid="scripture-books-resize-handle"`), automatic abbreviated book labels (`<= 104px`) preserving full `aria-label` and `title`, and adaptive 1/2/3-column chapter & verse grids.
3. **`TranslationPicker.tsx`:** Compacted translation pills, secondary translation `<Select>`, and swap button into a single row (`h-6`) with full names on hover `title`.
4. **Tests:** Extended `tests/unit/scripturePickerDensity.test.ts` and added `tests/unit/components/ScriptureLibraryBrowser.responsive.test.tsx`.
