# CLN-10 — Unify text measurement & interactive box canvas

## Design Review

- **Blast radius:**
  - `src/shared/slideDocuments/richText/authoredOverflow.ts` (`resolvePaddingInsetsPx`, subtract padding from `contentWidthPx` / `contentHeightPx`)
  - `src/renderer/src/components/workspace/SlideDeckEditor.tsx` (use real `referenceWidth`/`referenceHeight` instead of `640x360`; `SortableSlideCard` thumbnail via `SlideStageContent`)
  - `src/renderer/src/components/workspace/SlideStageContent.tsx` (`renderRegionText` uses real region geometry instead of `referenceWidth / 2`)
  - `src/renderer/src/components/stage/StageProfileCompositor.tsx` (`overflow: 'shrink'` measures against real widget box geometry instead of `min(..., 8vw)`)
  - `src/renderer/src/components/designCanvas/InteractiveBoxCanvas.tsx` (new shared canvas shell used by `DesignCanvas.tsx`, `DisplayRegionCanvas.tsx`, and `StageProfileEditor.tsx`)
  - `src/renderer/src/components/workspace/SlideEditor.tsx` (thumbnails via `<SlideStageContent compact />`)
- **Edge cases:**
  - Clamp `contentWidthPx` and `contentHeightPx` to `Math.max(1, ...)` when padding exceeds box dimensions.
  - `InteractiveBoxCanvas` `keydown` handler ignores `input`/`textarea`/`contenteditable` and calls `e.stopPropagation()` on Escape when cancelling a gesture inside a modal (`StageProfileEditor`).
  - Thumbnails pass `playback={undefined}` so `<video>` elements don't auto-play in grids.
- **Test plan:** Run all tests in `tests/unit/designCanvas*`, `tests/unit/displayTemplate*`, `tests/unit/stageProfile*`, `tests/unit/slideStageContent*`, `tests/unit/authoredOverflow*`, `npm run typecheck`, and `npm run lint`.

## Implementation Review — Iteration 1

- **Reviewer:** Independent fresh `self` subagent (`01257ffc`)
- **Verdict:** `CHANGES_REQUIRED`
- **Findings addressed:**
  1. `StageProfileEditor.tsx`: tracked `selectedWidgetIds` array alongside `selectedWidgetId` so Shift+click / marquee multi-selection does not collapse back to `[primaryId]`.
  2. `InteractiveBoxCanvas.tsx` & `StageProfileEditor.tsx`: added `if (stopKeyDownPropagation) event.stopPropagation()` on Escape gesture cancel and enabled `stopKeyDownPropagation` on `StageProfileEditor`.
  3. Added `tests/unit/components/StageProfileEditor.test.tsx` covering `InteractiveBoxCanvas` widget selection and Shift+click multi-selection.
  4. Formatted `tests/unit/stageProfileCompositor.test.tsx` with Prettier to eliminate the lint warning.

## Implementation Review — Iteration 2

- **Reviewer:** Independent fresh `self` subagent (`77864c00`)
- **Verdict:** `PASS` across all 7 dimensions (UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency).
- **Verified gates:**
  - `npm run typecheck`: PASS (0 errors).
  - `npm run lint`: PASS (0 errors).
  - Targeted Jest suites: `tests/unit/shared/richText.test.ts`, `tests/unit/stageProfiles.test.ts`, `tests/unit/slideStageContent.test.tsx`, `tests/unit/stageProfileCompositor.test.tsx`, `tests/unit/components/StageProfileEditor.test.tsx` (5/5 suites, 34/34 tests); `tests/unit/components/DesignCanvas.test.tsx`, `tests/unit/shared/designCanvas.test.ts`, `tests/unit/richTextOutputParity.test.tsx` (3/3 suites, 29/29 tests); `tests/unit/components/DisplayTemplateEditor.test.tsx` (1/1 suite, 15/15 tests).

## Completion Summary

- Fixed `authoredOverflow.ts` (`resolvePaddingInsetsPx`) to subtract horizontal and vertical padding from `contentWidthPx` / `contentHeightPx` clamped to `>= 1`.
- Replaced hardcoded `640x360` overflow geometry in `SlideDeckEditor.tsx`, `referenceWidth / 2` in `SlideStageContent.tsx` (`regionContentBox(region)`), and static `min(..., 8vw)` in `StageProfileCompositor.tsx` with real box geometry via `measureAuthoredOverflowFromGeometry`.
- Extracted shared `InteractiveBoxCanvas` in `src/renderer/src/components/designCanvas/InteractiveBoxCanvas.tsx` and migrated `DesignCanvas.tsx`, `DisplayRegionCanvas.tsx`, and `StageProfileEditor.tsx` onto it.
- Unified slide thumbnails in `SlideEditor.tsx` and `SlideDeckEditor.tsx` (`SortableSlideCard`) to render `<SlideStageContent compact />` without `playback`.
