# UI-09 Log — Simplify Service Archive Search, Filters & Maintenance Controls

## Design Review

- **Status:** Approved (2026-11-18)
- **Root Cause Identified:**
  - `ArchiveSearchBar.tsx:119-198` renders 6 source chips and raw `From`/`To` date inputs inline at all times.
  - `ArchiveWorkspace.tsx:313-319` renders `Saved Queries` and `Collections` unconditionally below the primary service list & detail view.
  - `ArchiveIndexStatus.tsx:88-142` renders 4 low-level maintenance buttons (`Reconcile`, `Audit`, `Full rebuild`, `Compact`) inline in the main Archive footer.
- **Blast Radius:**
  - `src/renderer/src/components/archive/labels.ts` (`computeArchiveDatePresetRange`)
  - `src/renderer/src/components/archive/ArchiveSearchBar.tsx` (collapsible filters + date presets + active filter badge)
  - `src/renderer/src/components/archive/ArchiveWorkspace.tsx` (collapsible `Saved & Collections` drawer)
  - `src/renderer/src/components/archive/ArchiveIndexStatus.tsx` (overflow `...` `Dropdown` for maintenance actions)

## Implementation Review

- **Verdict:** **PASS** (2026-11-18)
- **Dimensions:** UX (PASS), Correctness (PASS), Edge cases (PASS), Performance (PASS), Testing (PASS), Architecture (PASS), Consistency (PASS).
- **Quality Gates:**
  - `npm run typecheck`: PASS (0 errors)
  - `npm run lint`: PASS (0 errors)
  - `npx jest tests/unit/serviceArchive/archiveLabels.test.ts tests/unit/components/ArchiveWorkspace.test.tsx tests/unit/serviceArchive/archiveStore.test.ts`: PASS (3 suites, 14/14 tests)

## Completion Summary

1. **`labels.ts`:** Added `ArchiveDatePreset` (`'7d' | 'month'`) and `computeArchiveDatePresetRange` using local calendar `YYYY-MM-DD` formatting.
2. **`ArchiveSearchBar.tsx`:** Moved source chips, date presets (`Last 7 days`, `This month`), custom `From`/`To` inputs, and `Reset` into a collapsible `archive-filters-panel` toggled by `archive-filters-toggle` with an active filter count badge (`archive-filters-badge`).
3. **`ArchiveWorkspace.tsx`:** Added a collapsible `Saved & Collections` drawer (`archive-side-panels-toggle`, collapsed by default) so the primary past-services list and detail view get full height.
4. **`ArchiveIndexStatus.tsx`:** Replaced the 4 inline maintenance buttons with a `...` `Dropdown` (`archive-maintenance-menu`) while keeping `Cancel` inline during active jobs.
5. **Tests:** Added `tests/unit/serviceArchive/archiveLabels.test.ts` and `tests/unit/components/ArchiveWorkspace.test.tsx`.
