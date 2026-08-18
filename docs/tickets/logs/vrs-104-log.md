# VRS-104 — Rebuild scripture verse selection as segment-based multi-select

**Ticket:** VRS-104
**Epic:** 23 — Foundation Refactor + Layout
**Status:** In review
**Opened:** 2026-08-18

## Design Review

**Date:** 2026-08-18
**Tree:** `vrs-104` from `main` at `619f38e` (VRS-162 dual sqlite bindings merged; VRS-102 keyboard scopes on main)
**Verdict:** **Proceed as scoped.** One concern (store-owned multi-segment selection). Do not split. Do not pull VRS-105, VRS-106, VRS-112, or Epic 26.

### Blast radius

| Module                                                              | Why                                                                                   |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `src/shared/types.ts`                                               | `ScriptureRef` / `ProjectItem.scriptureRef` gain optional `segments`                  |
| **New** `src/shared/scriptureReference.ts`                          | Normaliser, mutators, format/parse                                                    |
| `src/renderer/src/stores/scriptureStore.ts`                         | Replace `selectedVerseStart`/`End` + `setVerseRange`; `loadPreviewVerses`             |
| `src/renderer/src/utils/scriptureSlides.ts`                         | Accept selected verses; keep per-verse gap = absent slides                            |
| `src/renderer/src/components/workspace/ScriptureLibraryBrowser.tsx` | Delete `splitReference`/`parseNumbers`/three-state click; wire pointer + `verse-grid` |
| `src/renderer/src/components/workspace/ScriptureViewer.tsx`         | Delete local selection; same hook as the library                                      |
| `src/renderer/src/components/workspace/SongLibraryBrowser.tsx`      | Read composed selection / `loadedVerses` derived from it                              |
| `src/renderer/src/agenda/useAddToAgenda.ts`                         | Write `segments` plus bounding `verseStart`/`verseEnd`                                |
| `src/renderer/src/App.tsx`                                          | Preview identity comparison uses segments; restore via `applyScriptureRef`            |
| **New** `src/renderer/src/hooks/useVerseSelection.ts`               | Pointer + keyboard grammar                                                            |
| `src/renderer/src/keyboard/scope.ts`                                | `verse-grid` already reserved by VRS-102                                              |
| `tests/unit/stores/scriptureStore.test.ts`                          | Reset shape                                                                           |
| `tests/unit/utils/scriptureSlides.test.ts`                          | Discontinuous per-verse                                                               |
| **New** `tests/unit/shared/scriptureReference.test.ts`              | Round-trip + split/merge                                                              |

**IPC:** `getVersesByRange` stays a single contiguous range. Load the **full chapter** once; filter in the renderer by segments.

**Favourites / recents / DB:** unchanged range-only. Ticket out of scope.

### Duplication check

- No `scriptureReference` helper existed. `splitReference` / `parseNumbers` lived only in `ScriptureLibraryBrowser.tsx` — **move**, do not copy.
- MediaBrowser ctrl/shift uses an implicit last-selected anchor. Do **not** reuse it.
- `useKeyboardScope` is the VRS-102 primitive. Verse chords register as `verse-grid`.
- `buildScriptureSlides` stays the only scripture→slides function.
- `parseReference` takes a `resolveBook` callback so the UI can match installed books.

### Interface proposal

Amend the ticket’s `bookCode: string` to **`bookNumber` + `bookName`**, matching `ScriptureRef` after VRS-092. Canonical book identity is VRS-112.

`scriptureStore`: `selection`, `selectionAnchor`, `selectionFocus`; `chapterVerses` (full chapter); `loadedVerses` derived as verses in the selection (empty selection → empty).

`useVerseSelection` returns pointer handler, `verse-grid` root props, `isSelected`, `isFocused`, `selectAll`, `formattedReference`.

`ScriptureRef.segments?: VerseSegment[]` with `verseStart`/`verseEnd` kept as the bounding range.

### Edge cases

- Empty selection: no highlights; no auto-preview of verse 1.
- `Ctrl+Click` inside `12-18` on 15 → `12-14,16-18`.
- Book/chapter change clears selection, anchor, and focus together.
- Saved plans without `segments`: honour `verseStart`/`verseEnd`.
- Typed cross-chapter (`1 John 2:1-3; 3:2`) parses; pointer cannot cross chapters (VRS-106).
- `Ctrl+A` stays reserved — Select all is a **button**.
- macOS: `metaKey` counts as Ctrl for pointer grammar.

### Test plan

- Unit `scriptureReference.test.ts`: AC round-trips, toggle split, merge, malformed → null.
- Unit store: book/chapter clear selection+anchor; `loadedVerses` filters `chapterVerses`.
- Unit `buildScriptureSlides` with gapped verses (12–14, 16–18).
- Unit agenda builder: `scriptureRef.segments` matches slides.

### Too large?

No. UI chrome (VRS-105) and cross-chapter pointer (VRS-106) stay out.

## Implementation Review

**Date:** 2026-08-18
**Iteration:** 1
**Reviewers:** independent generalPurpose (7 dimensions); Bugbot interrupted

| Dimension    | Verdict          |
| ------------ | ---------------- |
| UX           | CHANGES_REQUIRED |
| Correctness  | PASS             |
| Edge cases   | CHANGES_REQUIRED |
| Performance  | PASS             |
| Testing      | PASS             |
| Architecture | PASS             |
| Consistency  | PASS             |

**Overall: CHANGES_REQUIRED**

1. Typed/restored selections left `selectionAnchor` null, so Shift+Click replaced instead of extending.
2. Ctrl-click on a whole-chapter segment (Psalm 23) dropped the chapter instead of splitting.
3. Enter with no `onEnterPreview` still consumed the event.

## Implementation Review

**Date:** 2026-08-18
**Iteration:** 2
**Reviewers:** [Bugbot](f5ff1c60-f7c9-4e2d-a288-3e757b761e3b) (3 findings); [implementation review](395226cb-f164-431c-ba74-b01cdf122fcf) **PASS** on all seven dimensions

Fixed iteration-1 items (`selectionCursorsFromSegments`, `expandWholeChapter` before toggle, Enter returns false).

Bugbot then found: empty preview cleared `activeServiceId`; `John 3:` parsed as whole chapter; whole-chapter recents skipped. Those were fixed next.

## Implementation Review

**Date:** 2026-08-18
**Iteration:** 3
**Reviewers:** [Bugbot](4583b89a-152a-4e35-9195-ab99287dc13c); [implementation review](84c5b97e-5bab-47e8-808b-60a580710727)

| Dimension    | Verdict          |
| ------------ | ---------------- |
| UX           | PASS             |
| Correctness  | CHANGES_REQUIRED |
| Edge cases   | PASS             |
| Performance  | PASS             |
| Testing      | PASS             |
| Architecture | PASS             |
| Consistency  | PASS             |

**Overall: CHANGES_REQUIRED**

Unused `activeChapter` in `applyScriptureRef` failed typecheck/lint. Continuous slide ids collided for gapped vs contiguous envelopes. Fixed: remove unused binding; gapped continuous ids use `verseRunKey` (`12-14_16-18`). Empty-preview keeping the agenda item was the iteration-2 fix and was kept. Continuous `isVerseActive` already required `isSelected`.

## Implementation Review

**Date:** 2026-08-18
**Iteration:** 4
**Reviewers:** [Bugbot](03f8d346-70c6-44a4-ac44-a873c2322c52); [implementation review](0eab857d-4fcd-437d-8500-6675fd572722)

**Overall: CHANGES_REQUIRED**

1. Chapter-only typing used a stale `activeChapter` after `selectBook` (Genesis 3 → John 3 skipped `selectChapter`).
2. Plain arrows replaced a multi-verse selection.

Fixed: `ensureBookAndChapter` re-reads store after awaits; arrows move focus when a selection already exists. Tests: `selects a new book chapter even when the chapter number matches the previous book`; `plain arrows move focus without wiping a composed selection`.

## Implementation Review

**Date:** 2026-08-18
**Iteration:** 5
**Reviewers:** [Bugbot](b766eb03-345c-421d-864f-9af8d01f56f9) (3 findings, fixed); [implementation review](54803ff8-bed3-4201-8903-026d81956177) **PASS** on all seven dimensions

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

Quality gates: `npm run typecheck` 0 errors; `npm run lint` 0 warnings; `npm test` 98 suites / 579 passed.

Bugbot follow-ups after the PASS: clear `selectionVerses` before `setSelection` in `applyScriptureRef`; reset reference-input focus on tab change; preview identity uses `selection.translationId` when `activeTranslationId` is still empty.

## Completion Summary

Merged as PR #44 (`vrs-104` → `main`). Verse selection is now a single store-owned `ScriptureSelection` of `VerseSegment[]` with explicit `selectionAnchor` / `selectionFocus`. Both the lookup chip grid and the chapter viewer share `useVerseSelection` (`verse-grid` scope from VRS-102). Pointer grammar, typed-reference parsing, and slide ids live in `src/shared/scriptureReference.ts` plus the existing VRS-093 slide builder.

Divergences from the original ticket:

- Segments store `bookNumber` + `bookName`, not `bookCode` (canonical ids stay VRS-112).
- Cross-chapter **pointer** stays VRS-106; typed/restored cross-chapter refs already work.
- IPC is still `getVersesByRange`; the renderer loads the chapter and filters by segments.
- Favourites stay range-only.
- `Ctrl+A` is not bound (global select-all). Chapter select-all is a button.

Issues found in implementation review and how they were fixed: typed refs now set cursors; whole-chapter Ctrl-click splits via `expandWholeChapter`; incomplete `John 3:` is rejected; empty preview no longer clears `activeServiceId`; `ensureBookAndChapter` re-reads the store after `selectBook`; plain arrows move focus instead of wiping a composed selection; gapped continuous slide ids use `verseRunKey`.

Quality gates at merge: `npm run typecheck` 0 errors; `npm run lint` 0 warnings; `npm test` 98 suites / 579 passed.
