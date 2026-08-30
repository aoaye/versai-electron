# VRS-154 — Add explorer-style slide selection and bulk deck operations

**Ticket:** VRS-154
**Epic:** 26 — Advanced Authoring & Display Design
**Status:** Complete
**Updated:** 2026-08-30

---

## Design Review

**Verdict:** Proceed. Dependencies VRS-102 and VRS-153 are satisfied. Do not copy MediaBrowser’s last-id anchor limitations; extract a shared ordered-selection machine. Canvas/element selection stays VRS-155.

### Blast radius

| Area              | Paths                                                                 |
| ----------------- | --------------------------------------------------------------------- |
| Ordered selection | New `src/shared/orderedSelection/` + thin `useOrderedSelection`       |
| Editor            | `SlideDeckEditor.tsx` — multi-select thumbnails, bulk bar, multi-drag |
| Commands          | Bulk builders composing VRS-153 `compound` / existing leaf cmds       |
| Keyboard          | Extend existing `deck-editor` scope (no new scope id)                 |
| Do not touch      | Live output / agenda undo; MediaBrowser adopt is follow-up            |

### Duplication check

MediaBrowser Ctrl/Shift click uses `selectedIds[last]` as implicit anchor and has no keyboard grammar — do not port. Scripture `useVerseSelection` is domain-specific; reuse UX ideas only. Reuse dnd-kit patterns from ServiceFlow for multi-drag with deck-specific drop math. All mutations go through `history.dispatch` / `compound`.

### Interface proposal

- `OrderedSelectionState` (`selectedIds`, `cursorId`, `anchorId`) + pure reducers in `src/shared/orderedSelection/`
- `useOrderedSelection` — React binding + platform modifier mapping
- Bulk builders → `compound` of `removeSlide` / `insertSlide` / `reorderSlide` / `updateSlideFields`
- Optional extracts: `SlideThumbnailList`, `DeckBulkActionBar`
- Primary inspector target = `cursorId` (or sole selection)

### Edge cases

Min-one-slide bulk delete blocked with toast and clean history; nearest survivor after delete; non-contiguous drag preserves relative order; Shift-click never uses last selected id as anchor; Ctrl+A / Escape in text fields must not select-all slides or fire live clear; drop no-op leaves history clean.

### Test plan

Unit: ordered-selection grammar + reconcile/delete survivors; bulk compound undo/redo; non-contiguous reorder. Hook/component: pointer grammar, deck-editor Escape without live-output. Gates: typecheck, lint, test.

### Sequencing

1. Shared ordered-selection machine + tests.
2. Hook + replace single `selectedSlideId` in editor.
3. Keyboard navigation/selection on `deck-editor`.
4. Bulk action bar + command builders.
5. Multi-drag reorder + insertion marker.
6. Harden reconcile/a11y + quality gates.

---

## Implementation notes (2026-08-30)

Implemented per design review sequencing.

### Shipped

- `src/shared/orderedSelection/` — pure machine (`replace` / `toggle` / `range` / `additiveRange` / `moveCursor` / `selectAll` / `clear` / `reconcile` / `afterDelete`) + `reorderPreservingSelection` / `nearestSurvivor`
- `src/renderer/src/hooks/useOrderedSelection.ts` — React binding; Ctrl vs ⌘ via `navigator.platform`
- `src/shared/slideDocuments/commands/bulkBuilders.ts` — bulk remove / updateFields / duplicate / reorder compounds
- `SlideDeckEditor.tsx` — multi-select thumbnails, a11y count live region, bulk bar, dnd-kit multi-drag with insertion marker, deck-editor keyboard grammar
- Tests: `orderedSelection.test.ts` (16), bulk undo cases in `deckEditorCommands.test.ts` (+2), Escape live-clear guards in `useGlobalKeyboardShortcuts.test.tsx` (+2)

### Deviations from design review

1. **Optional extracts skipped** — `SortableSlideCard` and the bulk bar stay inline in `SlideDeckEditor.tsx` (YAGNI; same behaviour).
2. **Bulk style/background apply** — uses projected `ProjectSlide` fields → `syncEditorSlidesIntoDocument` → `updateSlide` compounds (not raw `updateSlideFields`), because the inspector edits presentation fields.
3. **Escape** — collapses to cursor-only (not empty selection) so the inspector keeps a primary target; still returns `true` so live-output clear never runs.
4. **MediaBrowser** — not migrated (explicitly out of scope).

### Gates

- `npm run typecheck` — pass
- `npm run lint` — pass (0 warnings)
- `npm test` — 1119 passed, 1 skipped

---

## Implementation Review

### Iteration 1 — CHANGES_REQUIRED

- Drag could not place slides after the last thumbnail (`insertBeforeIndex = overIndex` only).
- Min-one-slide clean history was implemented in UI but untested.

### Iteration 2 — PASS

- Added `dropInsertBeforeIndex` (downward → `overIndex + 1`); insert-after marker; unit tests.
- `buildBulkRemoveSlides(orderedIds, selectedIds)` returns null when deck would empty; editor toasts without dispatch; dedicated test.

Gates: typecheck 0; lint 0; `npm test` 1119 passed / 1 skipped.

---

## Completion Summary

Shipped shared ordered-selection (`selectedIds` / `cursorId` / `anchorId`), bulk undoable deck commands, and SlideDeckEditor multi-select with keyboard grammar, accessible count, and dnd-kit multi-drag (including drop after last). Min-one-slide delete fails closed without history entries. Escape clears multi-select under `deck-editor` without live-output clear. Merged as PR #82.
