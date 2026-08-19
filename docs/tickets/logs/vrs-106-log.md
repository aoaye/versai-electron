# VRS-106 — Add opt-in continuous whole-book scripture scrolling

**Ticket:** VRS-106
**Epic:** 23 — Foundation Refactor + Layout
**Status:** Complete
**Opened:** 2026-08-18

## Design Review

**Date:** 2026-08-18
**Verdict:** Proceed. Scope is one concern (opt-in whole-book browse plus the pointer path that VRS-104 left for this ticket). Not too large if continuous stays single-column and `getVersesByRange` is left as the preview/slide query.

### Blast radius

| Area              | Files                                                                                                                                                                                            | Callers                                                                                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository        | `src/db/repositories/scriptureRepository.ts` — add `getVersesByBook`                                                                                                                             | New IPC handler only. `getVersesByRange` stays chapter-scoped.                                                                                                                      |
| IPC               | `src/main/ipc/handlers/bible.ts`, `src/preload/index.ts`, `src/shared/ipc/versaiApi.ts`                                                                                                          | Renderer store `loadBookVerses`. Follow `wrapHandler` + zod tuple from VRS-098.                                                                                                     |
| Persisted setting | `AppSettings.scriptureBrowseMode`, `src/shared/scriptureBrowseMode.ts`, `settingsStore.ts`, `src/main/store.ts`                                                                                  | `loadSettings` / `updateSettings`. Not a `FeatureFlags` / `VITE_*` flag.                                                                                                            |
| Settings UI       | `MediaSection.tsx`, `settingsSearch.ts`                                                                                                                                                          | Toggle plus disable of the VRS-105 column pills. This is the setter, not a second browse implementation.                                                                            |
| Store             | `scriptureStore.ts` — `bookVerses`, `loadBookVerses`, `clearBookVerses`, `setBrowseChapter`, `pendingBrowseChapter`; `applyVersePointer` / `moveSelectionFocus` accept a book-ordered verse pool | Viewer hook. `loadPreviewVerses` keeps `getVersesByRange`; when `bookVerses` already holds a requested chapter it may slice instead of re-querying (scroll-sync must not spam IPC). |
| Selection         | `src/shared/scriptureReference.ts` — `segmentsFromOrderedRange`; `applyPointerGesture` optional ordered pool for cross-chapter shift                                                             | Store pointer path. Picker and chapter-mode viewer keep the existing same-chapter gesture. Typed refs already work (VRS-104).                                                       |
| Viewer            | `ScriptureViewer.tsx` via new `useScriptureBrowse`; `VirtualList.tsx` gains `listRef` / `onRowsRendered` / functional `rowHeight`                                                                | Mounted from the Scriptures library tab. Chapter mode still renders the VRS-105 column list (no virtualisation).                                                                    |
| Keyboard          | `useVerseSelection.ts` — optional `browseSequence` + `onFocusMoved`                                                                                                                              | Viewer continuous only. Picker omits both so chip density cannot change visit order.                                                                                                |

`scriptureVerseLayout` (`per-verse` / `continuous` **slides**) is a different setting. Do not overload it.

### Duplication check

- Virtualisation already exists as `VirtualList` (`react-window` List v2). Extend that wrapper (`listRef`, `onRowsRendered`, `rowHeight` function). Do not wrap `List` a second way.
- Do not invent a second selection model. Cross-chapter shift builds `VerseSegment[]` from the book-ordered pool using the VRS-104 anchor `{ chapter, verse }` — never a list index or DOM node.
- Do not replace `getVersesByRange` with the book query. Preview and slides stay chapter-scoped.
- MediaBrowser / SongLibraryBrowser already virtualise; reuse `VirtualList`, not their row components.

### Interface proposal

- `scriptureBrowseMode: 'chapter' | 'continuous'` on `AppSettings` / `settingsStore`, default `'chapter'`. `normalizeScriptureBrowseMode(unknown) => 'chapter' | 'continuous'` (only the string `'continuous'` is continuous).
- `getVersesByBook(translationId, bookNumber)` — order by chapter then verse. Channel `bible:getVersesByBook`.
- `useScriptureBrowse()` — **single runtime reader** of `scriptureBrowseMode`. Loads/clears `bookVerses`, forces `effectiveColumns: 1` when continuous, builds header+verse rows, wires `scrollToRow` and two-way chapter nav. `ScriptureViewer` consumes the hook; it must not select `scriptureBrowseMode` from the store.
- `MediaSection` may read the setting to render the control and to **disable** (not silently ignore) the column pills. No other module branches on it.
- `segmentsFromOrderedRange(bookNumber, bookName, ordered, from, to)` — walk the verse pool between two addresses, collapse per chapter into `VerseSegment[]`.
- `applyPointerGesture(..., orderedVerses?)` — when shift (or ctrl+shift) and the anchor is a different chapter of the same book, use the ordered pool; otherwise existing same-chapter behaviour.
- `moveSelectionFocus({ chapter?: number; verse: number })` — omit chapter to keep `activeChapter` (picker).
- Flattened rows: `{ type: 'header'; chapter } | { type: 'verse'; verse: ScriptureVerseInfo }`. In-list headers plus a sticky overlay of the first visible verse's chapter (virtualised headers unmount).
- `pendingBrowseChapter` — picker `selectChapter` requests a scroll; `setBrowseChapter` from `onRowsRendered` updates the indicator without resetting selection.

Rejected: `FeatureFlags` / env flag; loading the whole Bible; two-column continuous; replacing `getVersesByRange`; a second selection model; promoting continuous to the default.

### Edge cases

- Missing / malformed stored mode → `'chapter'`.
- Chapter mode must never call `bible:getVersesByBook` (assert on the mock).
- Switching modes in either direction keeps `selection.segments`.
- Shift-extend after the anchor row is unmounted: gesture uses `{ chapter, verse }` + the verse pool, not DOM.
- Empty book / missing translation: no list, existing empty viewer.
- Arrow into an unrendered row: `scrollToRow({ index, align: 'smart' })`. Left/Right remain no-ops (continuous is one column).
- Scroll-sync must not wipe selection or rebuild slides from a new chapter load.
- Psalms ~2,400 verses: only near-viewport rows mounted (overscan 6 + viewport). Assert mounted row count, not timing.
- Typed `1 Kings 11:2-4; 12:1-3` already works in both modes (VRS-104); do not regress `loadPreviewVerses`.
- Cross-chapter formatted selection uses VRS-104 `formatReference` (semicolon form, e.g. `1 Kings 11:28-N; 12:1-3`), not a new compact `11:28-12:3` formatter.
- Restoring chapter mode restores the saved `scriptureViewerColumns`; continuous only disables the control.

### Test plan

- **Unit:** `normalizeScriptureBrowseMode`; `getVersesByBook` (test DB); `segmentsFromOrderedRange` / `applyPointerGesture` 11:28 → 12:3 with the pool and without requiring a mounted row; store: chapter mode never calls `getVersesByBook`, continuous `loadBookVerses`, mode switch keeps segments, `setBrowseChapter` does not reset selection; `buildScriptureBrowseRows` / row index helpers; `useVerseSelection` ArrowDown across a chapter boundary calls `onFocusMoved`; settings search index; VirtualList with ~2,400 rows asserts mounted row count ≪ rowCount.
- **Component:** MediaSection column pills `disabled` when continuous (or equivalent assertion on the settings row).
- **E2E:** optional pane-fit stays on the VRS-105 matrix; virtualisation mount count is a unit test so e2e does not need an installed Bible.

### Too large?

No. Dual translation stays Epic 25. Two-column continuous is out of scope. Picker density stays VRS-105. Promoting continuous to the default is a follow-up.

## Implementation Summary

Implemented the opt-in whole-book mode without replacing the chapter-scoped preview/slide path:

- `getVersesByBook` repository, validated Bible IPC, preload, and shared API contract;
- persisted `scriptureBrowseMode` with a Settings control and disabled column selector while continuous;
- one `useScriptureBrowse` orchestration hook for loading, flattened header/verse rows, scroll targeting,
  current-chapter synchronization, and effective single-column policy;
- virtualized whole-book rows with sticky chapter state and measured row heights;
- address-based cross-chapter pointer selection and keyboard traversal independent of mounted DOM rows;
- cached chapter slicing for preview when whole-book data is already present, avoiding scroll-sync IPC churn;
- a book/translation remount key so changing the visible chapter during continuous scrolling does not destroy
  virtual-list state or selection.

The implementation keeps `getVersesByRange` as the preview/slide query and leaves chapter mode as the default.
The E2E Go-Live assertion was made exact because the same toast text is intentionally exposed once visually and
once through the live region; Playwright strict mode correctly rejected the ambiguous selector.

## Verification

- `npm run typecheck` — PASS, 0 errors.
- `npm run lint` — PASS, 0 warnings.
- `npm test -- --runInBand` — PASS, 111 suites / 650 tests.

## Implementation Review (continued)

### Iteration 8–9

Independent 7-dimension review: **PASS**. Security: no medium+. Bugbot: **no bugs** after mode-based
library preserve and wheel/touch abandon of pending browse scroll.

Wheel/touchmove on the virtual list clears `pendingBrowseChapter` so a manual scroll can resync the
chapter indicator; scrollbar-drag during an in-flight jump remains an accepted residual.

## Implementation Review

### Iteration 1–3

Independent Bugbot and 7-dimension review. Security: no medium+ issues. Overall **CHANGES_REQUIRED**.

Fixed: initial `onRowsRendered` jumping to chapter 1; mode switch leaving stale `pendingBrowseChapter`;
ArrowDown without focus starting at book start; overlay sticky covering the first verse; App remounting the
viewer on every `activeChapter` change; cache `loadPreviewVerses` leaving `loading: true`; IPC path using a
stale chapter; recents/favorites following the browse-indicator chapter; column pills not tested as disabled.

### Iteration 4

Overall **CHANGES_REQUIRED**. Remaining P1: scroll-sync still retriggered preview/recents because the viewer
effect depended on `activeChapter` / `versesCount` / `bookVerses`, and `onPreviewScripture` always reset
`activeSlideId` to slide 1. Bugbot also flagged the chapter spinner gating the continuous list, stale
`bookVerses` during a translation switch, and pending-scroll being consumed on any `startIndex > 0`.

### Iteration 5

Fixes applied before re-review:

- Preview/recents effect depends on `currentSlides` / `selection.segments`, not browse-indicator fields.
  `handlePreviewScripture` keeps the current slide when it still exists in the new set.
- Continuous mode skips the chapter-empty spinner so the virtual list can mount.
- `loadBookVerses` clears `bookVerses` when translation or book identity changes.
- Pending scroll is consumed only when the visible chapter matches; mismatched rows do not follow the user
  mid-flight.

Accepted residuals: cross-chapter favorites still use VRS-104 `boundingRange` (first chapter); verse row
height remains a width-aware estimate rather than measured wrap.

Independent 7-dimension review: **PASS**. Security: no medium+ issues. Bugbot then flagged a high:
`selectChapter` treated any book-verse cache hit as `preserveSelection`, so a leftover cache after leaving
continuous mode could keep the old selection on a normal chapter pick.

### Iteration 6

- `selectChapter` preserves selection only when `preserveSelection: true`.
- The library chapter click passes that flag when `bookVerses` is loaded (continuous browse).
- Tests cover both the preserve path and the chapter-mode reset-with-stale-cache path.

Bugbot mediums after iteration 6 PASS: scroll-sync cache path reordered `loadedVerses` when
`activeChapter` led `chapterKeys`; library preserve still raced on a leftover cache until the
browse hook's effect cleared it.

### Iteration 7

- Whole-book `loadPreviewVerses` cache path filters from `bookVerses` in book order so browse-indicator
  changes keep `loadedVerses` identity for cross-chapter selections.
- Choosing One chapter in Settings clears `bookVerses` synchronously so chapter picks cannot preserve
  from a stale continuous cache.

Bugbot medium after iteration 7: during `loadBookVerses` the cache is emptied while
`bookVersesLoading` is true, so a chapter click used `preserveSelection: false` and wiped the
selection.

### Iteration 8

- Library chapter click preserves selection when continuous mode is on (`scriptureBrowseMode ===
'continuous'`), not via cache presence. That covers in-flight loads and the case where the viewer
  (and `useScriptureBrowse` load effect) is unmounted while the scriptures library stays open.
- Ticket AC updated: library may read the setting only for that preserve path; browse UI stays in
  `useScriptureBrowse`.
- Store test covers preserve while a whole-book load is in flight.

Accepted residual (not blocking): scrollbar-drag during an in-flight library chapter scroll is not
treated as user intent (wheel/touchmove clear `pendingBrowseChapter`). A distance heuristic was
rejected because it also abandons the initial jump from row 0 to a far chapter.

#### Implementation review (independent, iteration 7)

**Overall: PASS**

Bugbot mediums verified FIXED. Prior highs still FIXED. No new P1. Parent-reported gates:
typecheck 0, lint 0, `npm test` 111 suites / 649 tests. Focused re-run: 4 suites / 37 tests PASS
(`scriptureStore`, `MediaSection.scriptureBrowse`, `useScriptureBrowse`, `ScriptureViewer.browse`).

| Dimension    | Verdict | Evidence                                                                                                                                                                                                                                                                                                                                       |
| ------------ | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX           | PASS    | Opt-in Whole book / One chapter; columns disabled while continuous; sticky headers + virtual list; mode switch clears cache so chapter picks reset selection.                                                                                                                                                                                  |
| Correctness  | PASS    | Ticket ACs met. Mediums: cache path `filterVerses(bookVerses, …)` + `sameVerseIds` (`scriptureStore.ts` 452–468); Settings One-chapter `clearBookVerses()` (`MediaSection.tsx` 327–330). Tests: `keeps cross-chapter loadedVerses order when the browse indicator moves`; `clears cached book verses when switching back to one-chapter mode`. |
| Edge cases   | PASS    | `preserveSelection === true` only; reset with stale cache; translation switch clears `bookVerses`; pending consume only on chapter match; continuous skips chapter-empty spinner.                                                                                                                                                              |
| Performance  | PASS    | Whole-book cache avoids IPC on scroll-sync; identity preserve avoids slide rebuild; Psalms virtualised. Residual P2: estimated row heights.                                                                                                                                                                                                    |
| Testing      | PASS    | New/updated store + MediaSection tests import production modules; focused suites green.                                                                                                                                                                                                                                                        |
| Architecture | PASS    | Single runtime reader `useScriptureBrowse`; Settings only edits preference; `getVersesByRange` unchanged for preview/slides.                                                                                                                                                                                                                   |
| Consistency  | PASS    | Reuses `VirtualList`, VRS-104 anchor/segments, settings alongside other scripture prefs.                                                                                                                                                                                                                                                       |

**Prior highs (still fixed):** selectChapter preserve only with flag; preview effect deps on `currentSlides`/`selection.segments`; `isAlreadyPreviewed` in App + viewer; continuous spinner gate `!browse.isContinuous`; `loadBookVerses` clears on translation/book change; pending consume only when visible chapter matches.

**Residual P2 (accepted):** cross-chapter favorites/recents still `boundingRange` first chapter; continuous row height is width-aware estimate, not measured wrap.

## Completion

VRS-106 merged as PR #49. Opt-in continuous whole-book scripture browsing is on `main`.
Promoting continuous to the default remains a follow-up product decision.
