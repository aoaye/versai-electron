# UI-26 Log — Collapse Semantic Search Filter Controls & Fix Faint Text Contrast in Scripture Search and Suggestion Strip

## Design Review

- **Status:** Approved (2026-11-22, Reviewer `d1c58084-33b3-4eb0-bbd4-305df8b704d2`)
- **Blast Radius:**
  - `src/renderer/src/components/workspace/ScriptureLibraryBrowser.tsx` — add `searchOptionsOpen` (default `false`) toggled by a `"Search options"` button with an active summary `Badge` when non-default sensitivity/corpus is selected; replace hand-rolled sensitivity/corpus pill loops with `SegmentedControl`; replace hand-rolled amber status box with `<Banner variant="warning">`; raise faint contrast classes (`text-text-primary` / `text-text-secondary`).
  - `src/renderer/src/components/suggestions/SuggestionCardStrip.tsx` — replace unmapped/faint classes (`bg-surface-elevated/80`, `hover:bg-surface-muted`, `text-muted`, `text-foreground`) with `bg-background-elevated`, `hover:bg-background-secondary`, `text-text-primary`, `text-text-secondary`, `text-text-muted`.
  - Tests: update `tests/unit/components/SuggestionCardStrip.test.tsx`; add `tests/unit/components/ScriptureLibraryBrowser.semanticSearch.test.tsx`.
- **Key Decisions:**
  1. Reuse `SegmentedControl`, `Banner`, `Badge`, and `Button` from `src/renderer/src/components/ui/` while preserving `search-corpus-*` and `prepare-semantic-search` test IDs.
  2. Replace `text-muted` (which mapped to `--muted` background color in `tailwind.config.js`) with `text-text-secondary` / `text-text-muted` / `text-text-primary`.
- **Test Plan:**
  - `tests/unit/components/SuggestionCardStrip.test.tsx`
  - `tests/unit/components/ScriptureLibraryBrowser.semanticSearch.test.tsx`

## Implementation Review

- **Verdict:** PASS (2026-11-22, Independent Reviewer `8b94f334-3f8d-41bf-afa4-692591ee475d`)
- **Dimensions:** UX (PASS), Correctness (PASS), Edge cases (PASS), Performance (PASS), Testing (PASS), Architecture (PASS), Consistency (PASS)
- **Verification:**
  - `npm run typecheck:web` — passed (0 errors)
  - `npx eslint` on all 4 touched files — passed (0 errors, 0 warnings)
  - `npx jest tests/unit/components/SuggestionCardStrip.test.tsx tests/unit/suggestions/suggestionCardStrip.test.tsx tests/unit/components/ScriptureLibraryBrowser.semanticSearch.test.tsx tests/unit/components/ScriptureLibraryBrowser.responsive.test.tsx` — 4/4 suites passed

## Completion Summary

- Collapsed `Search sensitivity` (`Low`, `Normal`, `High`) and `Search in` (`Automatic`, `Current only`, `Selected`) behind a `"Search options"` toggle button (`searchOptionsOpen` default `false`) in `src/renderer/src/components/workspace/ScriptureLibraryBrowser.tsx`, showing an active summary `<Badge variant="info">` when collapsed with non-default options and reusing `SegmentedControl` + `<Banner variant="warning">`.
- Replaced faint/unmapped classes (`text-muted`, `text-foreground`, `bg-surface-elevated/80`, `hover:bg-surface-muted`, `text-amber-200`) in `src/renderer/src/components/suggestions/SuggestionCardStrip.tsx` and `ScriptureLibraryBrowser.tsx` with high-contrast semantic tokens (`bg-background-elevated`, `hover:bg-background-secondary`, `text-text-primary`, `text-text-secondary`, `text-text-muted`).
- Added contrast token assertions in `tests/unit/components/SuggestionCardStrip.test.tsx` and created `tests/unit/components/ScriptureLibraryBrowser.semanticSearch.test.tsx`.
