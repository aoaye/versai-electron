# VRS-105 — Make scripture browsing surfaces adapt to available width

**Ticket:** VRS-105
**Epic:** 23 — Foundation Refactor + Layout
**Status:** Complete
**Opened:** 2026-08-18

## Design Review

**Date:** 2026-08-18
**Verdict:** Proceed. Scope is one concern (container-driven scripture browsing layout plus viewer column setting). Not too large.

### Blast radius

| Area              | Files                                                                                                                                                                             | Callers                                                                                                               |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Persisted setting | `src/shared/types.ts` (`AppSettings.scriptureViewerColumns`), `src/shared/scriptureViewerColumns.ts` (normalize), `src/renderer/src/stores/settingsStore.ts`, `src/main/store.ts` | `updateSettings` / `loadSettings` only. Not on `AudiencePayload` (operator UI, not output).                           |
| Settings UI       | `MediaSection.tsx`, `settingsSearch.ts`                                                                                                                                           | Settings hub Media section, search index.                                                                             |
| Viewer layout     | `ScriptureViewer.tsx`, `src/renderer/src/utils/scriptureViewerLayout.ts`                                                                                                          | Mounted from `App.tsx` when the library tab is Scriptures.                                                            |
| Picker rails      | `ScriptureLibraryBrowser.tsx` lookup tab, `scripturePickerDensity.ts`                                                                                                             | Left-panel library only.                                                                                              |
| Keyboard          | `useVerseSelection.ts`                                                                                                                                                            | Viewer passes `columnCount` from the setting; picker keeps sequential arrows so chip density cannot change traversal. |
| E2E               | `tests/e2e/workspace-viewport.test.ts`                                                                                                                                            | Extends the VRS-101 drag matrix; Scriptures tab + lookup rails + viewer pane.                                         |

Existing `scriptureVerseLayout` (per-verse / continuous **slides**) is a different setting. Do not overload it.

### Duplication check

- Pane density vocabulary already lives in `paneDensity.ts` (`comfortable` / `compact` / `icon-only`, 420 / 300). Reuse `getPaneDensity`; do not invent a fourth tier.
- `useElementWidth` already ResizeObserves a pane. Use it for chips-per-row (a number), not a second observer.
- Verse row markup is duplicated for column 1 and column 2 in `ScriptureViewer.tsx`. Extract one render path driven by `splitIntoViewerColumns`.
- Do not copy VRS-104 selection / pointer logic. Traversal is a pure function the hook calls.

### Interface proposal

- `scriptureViewerColumns: 1 \| 2` on `AppSettings` / `settingsStore`, default `1`. `normalizeScriptureViewerColumns(unknown) => 1 \| 2` (anything other than `2` is `1`).
- `splitIntoViewerColumns(items, columns)` — midpoint split when `columns === 2`, single list otherwise.
- `nextVerseFromArrow({ origin, verseCount, key, layout })` — `layout: 'sequence' \| 1 \| 2`. Sequence (picker): all arrows ±1. Viewer 1: Up/Down ±1, Left/Right `null` (consumed no-op). Viewer 2: Up/Down reading order, Left/Right ± `ceil(n/2)` or `null` at the edge.
- `getScripturePickerDensity(width)` — book columns, chip columns, rail width, label size, whether books truncate. Floor `text-[10px]`. Comfortable: no book truncate; extra width adds chip columns before a third book column.
- `useVerseSelection({ columnCount?: 1 \| 2 })` — omit `columnCount` for sequence mode.

Rejected: individually resizable picker rails; viewport `sm:`/`md:`; keeping two viewer columns as the default; coupling picker Left/Right to chips-per-row.

### Edge cases

- Missing / malformed stored value → 1 column.
- Verse count 0 or 1: column stride 0 / Right is a no-op; one-column grid must not empty-split.
- Left/Right no-ops must **consume** the event inside `verse-grid` so they do not advance live slides.
- Lookup empty state must not use `col-span-N`.
- Width 0 before layout: treat as icon-only (same as `getPaneDensity`).
- Two rails + books must still fit at VRS-090 / 10% pane minimum without horizontal overflow.
- Chip-column changes must not rewrite `selection.segments` or visit order.

### Test plan

- **Unit:** `normalizeScriptureViewerColumns`; `splitIntoViewerColumns`; `nextVerseFromArrow` visit-once Down at both column counts, Right no-op at 1, same-row jump at 2; `getScripturePickerDensity` chip/book counts and truncate flag; `useVerseSelection` with `columnCount` 1 and 2.
- **Component:** not required beyond hook tests; rails are presentational wrapping of the density helper.
- **E2E:** from the VRS-101 matrix, switch to Scriptures, drag the left handle across its range, assert lookup rails `scrollWidth <= clientWidth` and chips stay inside their rail; drag the editor/preview split and assert the viewer (when mounted) does not overflow. Chip-count vs width is asserted in unit tests so e2e does not need an installed Bible.

### Too large?

No. Dual translation override stays Epic 25. Cross-chapter pointer stays VRS-106. Raw-control lint stays VRS-103.

## Implementation Review

**Date:** 2026-08-18
**Iteration:** 1
**Reviewers:** [Bugbot](e99202c6-2819-49e5-a8b8-b03827bee224); [implementation review](7d62f12f-30fd-46e0-9ab2-80a06bf475fd)

| Dimension    | Verdict          |
| ------------ | ---------------- |
| UX           | PASS             |
| Correctness  | CHANGES_REQUIRED |
| Edge cases   | CHANGES_REQUIRED |
| Performance  | PASS             |
| Testing      | PASS             |
| Architecture | PASS             |
| Consistency  | PASS             |

**Overall: CHANGES_REQUIRED**

1. `useElementWidth` never re-attached after leaving Lookup (stable ref, unmounted node).
2. 48px rail floors starved the books column at 10% of 1024px.
3. Empty `verse-grid` returned `false` from `moveFocus`, leaking arrows to live slides.

Fixes: `observeKey` on `useElementWidth`; rails reserve 40% for books and drop to one chip column under 160px; empty grids consume arrows; one-verse chapters stay a single column.

## Implementation Review

**Date:** 2026-08-18
**Iteration:** 2
**Reviewers:** [Bugbot](9d95acc7-82b7-42c2-8d7c-5ab0bd9f5a24); [implementation review](42cbb36a-db3d-4ff4-b2a9-ce799b605b45)

Seven dimensions PASS. Bugbot found a high: both surfaces registered one `verse-grid` handler map, last mount won, so Lookup used viewer Left/Right (no-op in one-column mode).

Fix: register handlers per scope root element; dispatch from `document.activeElement`. Test: `keeps picker sequence arrows when a one-column viewer is also mounted`.

## Implementation Review

**Date:** 2026-08-18
**Iteration:** 3
**Reviewers:** [Bugbot](4dde0e5a-1ac8-489a-a535-a3598e8f6593); [implementation review](bcd187ce-d5c1-40d6-bde0-355996c9ea09)

Seven dimensions PASS. Bugbot medium: two-column Left/Right with null focus used origin `0` and jumped mid-chapter.

Fix: consume those chords as a no-op. Test: `does not invent a mid-chapter origin for two-column Left/Right without focus`.

## Implementation Review

**Date:** 2026-08-18
**Iteration:** 4
**Reviewers:** [Bugbot](498e54f1-d1e5-4692-a4f8-d46d7dd5f2e7) (no bugs); [implementation review](3c9ae1d3-d0b0-41e9-9fed-a9c9a4e97e58) **PASS** on all seven dimensions

| Dimension    | Verdict |
| ------------ | ------- |
| UX           | PASS    |
| Correctness  | PASS    |
| Edge cases   | PASS    |
| Performance  | PASS    |
| Testing      | PASS    |
| Architecture | PASS    |
| Consistency  | PASS    |

**Overall: PASS**

Quality gates: `npm run typecheck` 0 errors; `npm run lint` 0 warnings; `npm test` 101 suites / 599 passed.

## Completion Summary

Merged as PR #45 (`vrs-105` → `main`). Both scripture surfaces now size from their own container. The viewer defaults to one column via persisted `scriptureViewerColumns` (`1 | 2`); traversal is a pure `nextVerseFromArrow` so Up/Down always walk reading order and Left/Right move one column (no-op in single column). The lookup rails dropped `w-[72px]` / `grid-cols-*`; chip and book counts come from `getScripturePickerDensity` plus `useElementWidth`.

Divergences from the original ticket:

- Density is computed in JS (`getScripturePickerDensity` + `useElementWidth`) rather than Tailwind `@[px]:grid-cols-*`, because chip counts are numbers the empty state and tests need.
- Lookup label floor is `text-[10px]`.
- Chapter/verse rails reserve ~40% of the pane for books and drop to one chip column under 160px so a 10% pane still fits.
- Keyboard scopes register per root element so Lookup keeps sequence arrows when a one-column viewer is also mounted.

Issues found in implementation review and how they were fixed: `useElementWidth` re-attaches via `observeKey` after leaving Lookup; empty `verse-grid` consumes arrows; one-verse chapters stay a single column; two-column Left/Right without focus is a no-op instead of jumping mid-chapter.

Quality gates at merge: `npm run typecheck` 0 errors; `npm run lint` 0 warnings; `npm test` 101 suites / 599 passed.
