# VRS-153 — Add editor commands, history, and clipboard transactions

**Ticket:** VRS-153
**Epic:** 26 — Advanced Authoring & Display Design
**Status:** Complete
**Updated:** 2026-08-30

---

## Design Review

**Verdict:** Proceed as scoped. Blocked by VRS-152 (Complete). Wire command/history/clipboard to existing list and property edits only; canvas gestures stay VRS-155.

### Blast radius

| Area              | Paths                                                             |
| ----------------- | ----------------------------------------------------------------- |
| Commands / invert | New `src/shared/slideDocuments/commands/`                         |
| Clipboard         | New `src/shared/slideDocuments/clipboard/`                        |
| History hook      | New `src/renderer/src/hooks/useDeckEditorHistory.ts`              |
| Editor            | `SlideDeckEditor.tsx` — replace direct `setSlides` / manual dirty |
| Keyboard          | New `deck-editor` scope; block agenda Ctrl+Z while focused        |
| Do not touch      | `serviceFlowStore` agenda undo stack                              |

### Duplication check

Do not reuse agenda `past`/`future`. Do not put deck history in a global Zustand store. Reuse `stableIds` for paste id minting and `NativeDeckDocument` as the command aggregate.

### Interface proposal

- `DeckCommand` + `applyCommand` / `invertCommand` (pure)
- `DeckTransaction` for gesture/typing coalesce
- `useDeckEditorHistory`: bounded stack, save revision, dirty derivation, undo/redo
- Versioned clipboard MIME payload + text/image fallbacks
- Keyboard scope `deck-editor` for undo/redo/paste

### Edge cases

Last-slide delete rejected; redo cleared on new branch; typing coalesce vs selection change; pointer transaction with 100+ intermediates → one entry; cross-deck paste new ids; malformed clipboard safe; title/loop dirty via revision or explicit meta commands.

### Test plan

Named command undo/redo tests; synthetic 100-update transaction; typing coalesce; dirty↔save revision; 500-op bounds; cross-deck paste; malformed clipboard; quality gates.

### Sequencing

1. Pure commands + invert + tests.
2. History hook (bounds, coalesce, dirty).
3. Wire SlideDeckEditor handlers.
4. Clipboard + keyboard scope.

---

## Implementation Review

### Iteration 1 — CHANGES_REQUIRED

Prior issues: title Ctrl+Z vs deck undo; typing coalesce keyed on selection length; plain-text paste via invisible elements; missing-asset paste; oversize history trim dropping newest entry.

### Iteration 2 — PASS

Fixes verified:

- Title field uses `data-deck-meta="title"`; undo/redo skip only that target so duration/transition inputs still drive deck history (Bugbot follow-up).
- Typing coalesce uses stable `'slide-text'` selection key; `onSelect` breaks only when caret/range differs from last `onChange`.
- Plain-text paste calls `updateActiveSlide({ text })`.
- `missing_asset` toasts without dispatch; oversize `trimPast` keeps `length > 1` guard; test `retains the newest history entry when a single commit exceeds memory bounds`.

Gates: `npm run typecheck` 0; `npm run lint` 0 warnings; `npm test` 1097 passed / 1 skipped.

Independent reviewers: generalPurpose PASS (all seven dimensions); Bugbot one finding fixed; re-review PASS.

---

## Completion Summary

Shipped editor-local `DeckCommand` apply/invert, bounded history (`useDeckEditorHistory`), and versioned clipboard paste for `SlideDeckEditor`. Undo/redo/paste live on the `deck-editor` keyboard scope without touching agenda undo. Typing coalesces until selection/focus breaks; pointer transactions batch intermediates; oversize history retains the newest entry. Plain-text paste updates visible slide text; missing assets toast and leave the document unchanged. Merged as PR #81.
