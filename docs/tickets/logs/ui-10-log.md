# UI-10 Log — Clean Up Settings Hub Duplication, Developer Jargon & Global Search Legibility

## Design Review

- **Status:** Approved (2026-11-17)
- **Root Causes Identified:**
  - `OutputsSection.tsx:284-377` renders `display-routing` and `outputs-displays` back-to-back with identical display dropdowns (`display-routing` uses `reopenAllOnEnable: true`, `outputs-displays` uses `reopenAudienceOnEnable: true`).
  - `AudioSection.tsx:210-213` exposes internal ticket IDs (`VRS-169 / VRS-171 / VRS-216 / VRS-217`) in user copy.
  - `MediaSection.tsx:264-301` renders a raw JSON schema developer spec inline above `Import Songs (Bulk)`.
  - `GeneralSection.tsx:109-117` renders `Application Language` as a raw `"en"` text input instead of a `<Select>` with `English (en)`.
  - `GlobalSearchBar.tsx:42,240-244` uses an overlong placeholder (`Search… (Ctrl+F / Ctrl+K) · song: media: slide:`) that truncates in `w-[280px]` and a `text-[7px] text-text-muted` shortcut legend.
- **Blast Radius:** `OutputsSection.tsx`, `settingsSearch.ts`, `AudioSection.tsx`, `MediaSection.tsx`, `GeneralSection.tsx`, `GlobalSearchBar.tsx`.

## Implementation Review

- **Iteration 1 (2026-11-17):** `CHANGES_REQUIRED` — `Testing` dimension requested unit test coverage in `tests/unit/globalSearchBar.test.tsx` for the updated `GlobalSearchBar` placeholder and dropdown shortcut legend.
- **Iteration 2 (2026-11-17):** **PASS** across all 7 dimensions (UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency).
- **Quality Gates (UI-10 files):**
  - `npx eslint` on all UI-10 files: PASS (0 errors, 0 warnings)
  - `npx jest tests/unit/globalSearchBar.test.tsx tests/unit/settingsSearch.test.ts tests/unit/components/AudioSection.test.tsx tests/unit/components/MediaSection.scriptureBrowse.test.tsx tests/unit/components/OutputsAndGeneralSection.test.tsx tests/unit/workspaceHeader.test.tsx`: PASS (6 suites, 44 tests)
  - Note: Repo-wide `typecheck` / `lint` / full `npm test` had unrelated failures from pre-existing `cln-07` working-tree edits and unrelated Windows retrieval suites; zero errors in any UI-10 file.

## Completion Summary

1. **`OutputsSection.tsx` & `settingsSearch.ts`:** Removed duplicate `display-routing` row, consolidated onto `outputs-displays` titled `Display Routing` with `{ reopenAllOnEnable: true }`, and merged search keywords.
2. **`AudioSection.tsx`:** Replaced internal `VRS-169 / VRS-171 / VRS-216 / VRS-217` ticket IDs with plain user-facing copy.
3. **`MediaSection.tsx`:** Collapsed the bulk JSON format schema behind a `View JSON format` / `Hide JSON format` toggle (`data-testid="toggle-json-format"`).
4. **`GeneralSection.tsx`:** Replaced the raw `"en"` text input with a `<Select>` showing `English (en)` (preserving any custom persisted language code).
5. **`GlobalSearchBar.tsx`:** Shortened default placeholder to `'Search… (Ctrl+K) · song: media:'` and increased dropdown shortcut legend to `text-[10px] text-text-secondary`.
6. **Tests:** Added/updated assertions in `OutputsAndGeneralSection.test.tsx`, `AudioSection.test.tsx`, `MediaSection.scriptureBrowse.test.tsx`, `settingsSearch.test.ts`, and `globalSearchBar.test.tsx`.
