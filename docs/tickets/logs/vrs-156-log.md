# VRS-156 — Add structured rich-text editing and text-box styling

**Ticket:** VRS-156
**Epic:** 26 — Advanced Authoring & Display Design
**Status:** Complete
**Updated:** 2026-08-30

---

## Design Review

**Verdict:** Proceed. Dependencies VRS-152 and VRS-155 are Complete. No TipTap/ProseMirror in tree — build a focused adapter over `RichTextDocument`. Do not Split unless product wants schema/renderer first then editor.

### Blast radius

| Area          | Paths                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------ |
| Schema        | Extend marks/styles/box overflow on VRS-152 types + validators/migrate/clipboard           |
| Pure ops      | New `src/shared/slideDocuments/richText/`                                                  |
| Editor        | Replace slide textarea with `RichTextEditor`; format toolbar + text-box inspector          |
| Canvas / live | Shared inert `renderRichTextDocument`; stop mark-stripping live path; no interactive links |
| History       | Reuse VRS-153 `updateElement` + typing coalesce with richer `selectionKey`                 |
| Do not touch  | Paid gates; generated pagination (VRS-120+); named styles (VRS-158)                        |

### Duplication check

Retire flat textarea→string as primary edit path for native rich text. One structured renderer for canvas/thumbnails/Preview/live. Markdown is input-only. No parallel text-undo stack.

### Interface proposal

- Schema: strikethrough, highlight, outline, shadow, lists, box padding/overflow `fixed`|`shrink` + `minFontSizePt`
- `richTextOps` / `markdownImport` / `normalizeRichText` / `DocumentRange`
- `renderRichTextDocument` (inert); `RichTextEditor` (DOM caret/IME only); `TextFormatToolbar` / `TextBoxInspector`; `authoredTextOverflow`

### Edge cases

Mixed/indeterminate toolbar; IME no mid-composition commits; RTL; locked elements; Escape exits text edit before selection clear; shrink proportional + min floor; fixed warns without new slides; no HTML in serialize; no capability gates.

### Test plan

Unit ops/markdown/overflow/validators; component mixed marks + IME/RTL; output parity fixtures; gates.

### Sequencing

1. Schema + validators + migrate.
2. Pure richText ops + markdown import.
3. Shared inert renderer + live/canvas wire.
4. RichTextEditor + SlideDeckEditor replace textarea.
5. Toolbar/inspector + mixed state.
6. Authored overflow fixed/shrink.
7. Parity + IME/RTL tests + gates.

---

## Implementation notes (2026-08-30)

Implemented per design-review sequence on branch `vrs-156`.

### What shipped

1. **Schema (additive, schemaVersion still 1):** extended `TextMark` / `TextStyle` / `BoxStyle` / `RichTextBlock.type` (`paragraph`|`bullet`|`numbered`) with strikethrough, highlight, outline, shadow, letterSpacing, super/subscript, padding, overflow `fixed`|`shrink`, `minFontSizePt`, vertical/horizontal align. Validators updated; migrate/clipboard accept new fields without breaking old decks.

2. **`src/shared/slideDocuments/richText/`:** DocumentRange/positions, mark helpers, ops (apply/toggle/block/element, insert/delete, scaleFontSizes), markdownImport (links → inert labels), normalize (strip HTML, merge spans), mixedState, authoredOverflow measure helpers.

3. **Renderer:** `renderRichTextDocument` / `renderSlideTextContent`; `renderStyledText` now routes through structured marks and never emits interactive `<a>`. DesignCanvas + SlideStageContent wired; projection attaches `richText` when content is structured (marks/lists/multi-span) so live path stops flattening where it matters.

4. **Editor:** `RichTextEditor` (model-driven; contentEditable presentation/IME only), `TextFormatToolbar`, `TextBoxInspector` — Core Free (`data-capability-gate="none"`). SlideDeckEditor replaced textarea; commits via `updateElement` + typing coalesce/`selectionKey`.

5. **Overflow:** fixed warns without size change/new slides; shrink scales to `minFontSizePt` and reports unresolved overflow in inspector.

### Deviations

- No TipTap/ProseMirror (as designed) — custom adapter.
- Projection omits `richText` for trivial single unmarked paragraphs so legacy migrate→project equality tests stay lossless; structured documents still project marks for live/Preview.
- IME/RTL covered by named unit + component tests (composition end commit; `dir="rtl"` + order asserts), not full browser IME automation.
- Schema version left at 1 (additive fields); no paid entitlement hooks added.

### Gates

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 185 suites passed (1 skipped), **1158 tests passed** (1 skipped)
- VRS-156-focused suites: **16 tests** across `richText.test.ts`, `richTextEditor.test.tsx`, `richTextOutputParity.test.tsx`, `slideStageContent.test.tsx`

### Status

Implementation review iteration 1 fixes applied; status In review (agentic-review) before PR.

---

## Implementation Review — iteration 1 (2026-08-30)

**Verdict:** CHANGES_REQUIRED addressed; ready for re-review.

### Fixes applied

1. **Selection restore** — `RichTextEditor` maps `DocumentRange` ↔ DOM via `[data-rich-block]` text nodes and restores caret in `useLayoutEffect` after model re-renders.
2. **List offsets** — list markers moved to CSS `::before` + `data-list-marker` (not DOM text); numbered ordinal uses consecutive numbered-run index (not `indent+1`).
3. **IME double-commit** — mid-composition `insertText` ignored; `compositionEnd` commit guarded against duplicate follow-up `insertText`.
4. **Shrink display** — `fontScale` from `measureAuthoredOverflowFromGeometry` passed into `renderRichTextDocument` on DesignCanvas and SlideStageContent without mutating authored sizes; inspector messaging unchanged.
5. **Markdown typing** — `applyMarkdownTypingShortcut` runs on the insert path after each commit.
6. **Paste** — mid-document paste uses `insertDocument` + `pasteMarkdownOrPlain` (structured spans/marks).
7. **Collapsed caret formatting** — `pendingMarks` / `onPendingMarksChange` wired through toolbar + editor.
8. **Slide switch** — `richTextRange` (and pending marks) reset on `selectedSlideId` and primary rich-text element change.
9. **Selected text element** — editor binds to canvas primary selection when it is a richText element; else first richText on slide.
10. **Box chrome** — live `SlideStageContent` uses `withBox: true` like DesignCanvas.
11. **Projection align** — trivial unmarked paragraphs keep live alignment via projected `SlideElement.align` (already copied from `block.align`); attaching `richText` solely for align was rejected because it breaks migrate→project lossless fixtures.
12. **Tests** — strengthened for IME, list markers/ordinals, shrink scale, markdown shortcut, structured paste, toolbar indeterminate, pending marks, boxStyle chrome, projection align, and `data-rich-block` parity.

### Gates

Gates (this iteration):

- `npm run typecheck` — pass (0 errors)
- `npm run lint` — pass (0 errors / 0 warnings)
- `npm test` — 185 suites passed (1 skipped), **1168** tests passed (1 skipped)

---

## Implementation Review — iteration 2 (2026-08-30)

**Verdict:** CHANGES_REQUIRED

Independent follow-up review after iteration-1 fixes. Focused rich-text suites: **33 passed**. `npm run typecheck` / `npm run lint`: pass.

### Prior required fixes — verification

| #   | Fix                                    | Verdict        | Evidence                                                                                                                                                                                                                                                                                                                                                                                    |
| --- | -------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Selection restore after re-render      | Present        | `RichTextEditor.tsx` `domPointToPosition`/`positionToDomPoint` + `useLayoutEffect` restore (`179:191:src/renderer/src/components/workspace/RichTextEditor.tsx`)                                                                                                                                                                                                                             |
| 2   | List markers CSS-only                  | Present        | `data-list-marker` attr (`139:145:src/renderer/src/utils/renderRichTextDocument.tsx`); CSS `::before` (`212:217:src/renderer/src/assets/main.css`); test `list markers are display-only…`                                                                                                                                                                                                   |
| 3   | IME no double / mid-composition commit | Present        | `composingRef` early-return (`252`); `lastComposedTextRef` guard (`269:276`); `compositionEnd` commit (`371:383`); tests `IME composition named test…`, `IME does not commit mid-composition…`                                                                                                                                                                                              |
| 4   | Shrink fontScale on canvas + stage     | Present        | DesignCanvas `fontScale: overflow.scale` (`96:100:…/DesignCanvas.tsx`); SlideStageContent element path (`282:292:…/SlideStageContent.tsx`); test `shrink fontScale is visible…`                                                                                                                                                                                                             |
| 5   | Markdown typing wired                  | Present        | `applyMarkdownTypingShortcut` in `commitInsert` (`228:242:…/RichTextEditor.tsx`); test `applies markdown typing shortcut…`                                                                                                                                                                                                                                                                  |
| 6   | Structured paste                       | Present        | `pasteMarkdownOrPlain` + `insertDocument` (`333:342:…/RichTextEditor.tsx`); test `structured paste mid-document…`                                                                                                                                                                                                                                                                           |
| 7   | Pending marks at caret                 | Present        | props/refs + insert marks (`217:224`); toolbar (`220:235` test `collapsed caret Bold sets pending marks…`)                                                                                                                                                                                                                                                                                  |
| 8   | Range reset on slide/element switch    | **Incomplete** | Parent resets `richTextRange` + `pendingMarks` (`314:319:…/SlideDeckEditor.tsx`), but `RichTextEditor` has **no** `key={richTextResetKey}` (`1100:1123`). Internal `range`/`rangeRef` survive slide/element switch; after remount of content, `useLayoutEffect` restores the **stale** caret into the new document while the toolbar shows `0:0`. Typing can insert at the previous offset. |
| 9   | Editor bound to selected richText      | Present        | `primaryRichText` prefers `canvasSelectedElementId` else first (`303:313:…/SlideDeckEditor.tsx`)                                                                                                                                                                                                                                                                                            |
| 10  | Live withBox chrome                    | Present        | SlideStageContent `withBox: true` (`279:282`); test `boxStyle round-trips through withBox chrome`                                                                                                                                                                                                                                                                                           |
| 11  | Align / projection acceptable          | Present        | `project.ts` copies `block.align` (`71`); comment on trivial unmarked omit (`18:21`); test `projection retains block align…`                                                                                                                                                                                                                                                                |
| 12  | Strengthened tests                     | Present        | Component + shared suites cover IME, list markers/ordinals, shrink scale, markdown, paste, indeterminate, pending marks, withBox, projection align, `data-rich-block` parity                                                                                                                                                                                                                |

### Dimensions

| Dimension    | Verdict          | Notes                                                                                 |
| ------------ | ---------------- | ------------------------------------------------------------------------------------- |
| UX           | CHANGES_REQUIRED | Slide/element switch leaves editor caret vs toolbar range inconsistent                |
| Correctness  | CHANGES_REQUIRED | Fix #8 incomplete end-to-end                                                          |
| Edge cases   | CHANGES_REQUIRED | Same — switch then type without re-clicking                                           |
| Performance  | PASS             | No live-path regressions observed in this pass                                        |
| Testing      | PASS (with gap)  | Strengthened suites green; no test asserts editor remount/reset on `richTextResetKey` |
| Architecture | PASS             | Shared renderer / ops / Core-Free controls intact                                     |
| Consistency  | PASS             | Projection align decision documented and tested                                       |

### Required before PASS

1. Remount (or otherwise hard-reset) `RichTextEditor` when `richTextResetKey` changes — e.g. `key={richTextResetKey}` on the editor in `SlideDeckEditor.tsx` — so internal caret/range cannot carry across slides/elements.
2. Add a focused test that switching the bound document/element resets editor selection to the document start (or equivalent remount behaviour).

### Gates (this review)

- Focused: `npx jest --coverage=false --testPathPatterns='richText|richTextEditor|richTextOutputParity|slideStageContent'` → **6 suites / 33 tests passed**
- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings

**Status:** remains **In review**; not ready for PR until fix #8 is closed end-to-end.

---

## Implementation Review — iteration 3 (2026-08-30)

**Verdict:** PASS (pending independent confirmation of #8 + layout align)

### Closed this iteration

1. **`key={richTextResetKey}`** on `RichTextEditor` — remounts caret/range on slide/element switch; test `remounts caret state when editor key changes…`.
2. **Layout-primary align** — `ProjectSlide.textAlign` projected from flat/layout markers (not free elements, to keep migrate→project lossless); `SlideStageContent` applies authored `textAlign`; migrate round-trips `slide.textAlign` into layout marker content; tests for free-element `align` + layout `textAlign`.

Focused suites green (53 including slideDocuments). typecheck/lint 0.

Independent confirmation: **PASS**.

---

## Completion Summary

Shipped structured rich-text schema/ops, RichTextEditor + format/toolbar/inspector (Core Free), inert shared rendering on canvas and live outputs, fixed/shrink authored overflow, and markdown typing/paste without HTML persistence. Review closed selection remount, IME guards, shrink display scale, and layout textAlign projection. Merged as PR #84.
