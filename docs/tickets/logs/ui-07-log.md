# UI-07 Log — Redesign Display Template Editor into Visual Tabs & Graphical Controls

## Design Review

- **Status:** Approved (2026-11-18, Reviewer `4c5b6445-3c3b-408e-8017-dd3428ba200a`)
- **Root Cause Identified:**
  - `DisplayTemplateEditor.tsx` packs template list, canvas, safe margins, aspect policy, JSON import/export textareas, alignment/sizing buttons, style parameters, preview fixture, and the content×output assignment matrix into a single crowded modal.
  - `Audience`, `Stage`, and `Stream` assignment previews render at mismatched scale compared to the main preview fixture because `TemplatePreviewFixtures.tsx` did not establish a CSS query container (`containerType: 'inline-size'`), causing `SlideStageContent` `cqw` typography to resolve against the viewport instead of each preview card.
- **Blast Radius:**
  - `src/renderer/src/components/displayTemplateEditor/TemplatePreviewFixtures.tsx`
  - `src/renderer/src/components/displayTemplateEditor/MultiOutputPreview.tsx`
  - `src/renderer/src/components/designCanvas/InteractiveBoxCanvas.tsx`
  - `src/renderer/src/components/displayTemplateEditor/RegionGeometryInspector.tsx`
  - `src/renderer/src/components/workspace/TextBoxInspector.tsx`
  - `src/renderer/src/components/displayTemplateEditor/DisplayTemplateEditor.tsx`
  - `tests/unit/components/DisplayTemplateEditor.test.tsx`
  - `tests/unit/components/DesignCanvas.test.tsx`

## Implementation Review — Iteration 1

- **Verdict:** **CHANGES_REQUIRED** (2026-11-18, Reviewer `e5a07ae7-a355-40b4-b024-d332ca11ce3a`)
- **Findings:**
  1. `tests/unit/components/DesignCanvas.test.tsx:254` queried `screen.getByText('Fit')` and failed after `InteractiveBoxCanvas` converted the `Fit` button into an icon button (`aria-label="Fit to canvas"`).
  2. Clicking a region selector pill in the `Style & Typography` tab (`DisplayTemplateEditor.tsx:886-889`) updated `selectedIds`/`primaryId` without calling `selectionRef.current?.select(region.id)`, leaving `InteractiveBoxCanvas` selection out of sync when switching back to `Canvas & Layout`.
  3. Requested explicit test assertions in `tests/unit/components/DisplayTemplateEditor.test.tsx` for the new graphical alignment buttons (`region-h-align` / `region-v-align`) and `safe-area-*` sliders.
- **Fixes Applied:**
  1. Updated `tests/unit/components/DesignCanvas.test.tsx:254` to `screen.getByLabelText('Fit to canvas')`.
  2. Added `selectionRef.current?.select(region.id)` to the region pill `onClick` handler in `DisplayTemplateEditor.tsx:887`.
  3. Added test `commits safe-area sliders, graphical alignment buttons, and syncs region selection across tabs` in `tests/unit/components/DisplayTemplateEditor.test.tsx`.

## Implementation Review — Iteration 2

- **Verdict:** **PASS** (2026-11-18, Reviewer `95b54728-d845-427b-bd44-d8debc8d00b4`)
- **Dimensions:** UX (PASS), Correctness (PASS), Edge cases (PASS), Performance (PASS), Testing (PASS), Architecture (PASS), Consistency (PASS).
- **Quality Gates:**
  - `npm run typecheck`: PASS (0 errors)
  - `npm run lint`: PASS (0 errors, 0 warnings in UI-07 files)
  - `npx jest tests/unit/components/DisplayTemplateEditor.test.tsx tests/unit/components/DesignCanvas.test.tsx`: PASS (2 suites, 29/29 tests)

## Completion Summary

1. **`DisplayTemplateEditor.tsx`:** Restructured into 3 focused tabs (`Canvas & Layout`, `Style & Typography`, `Output Assignment`), widened `Dialog` to `max-w-[92vw] w-[1240px]`, moved JSON import/export into an `Import / Export` dropdown + modal (`template-actions-menu`), converted Safe Area inputs into `0–40%` range sliders, and synced region pill selection across tabs via `selectionRef.current?.select(region.id)`.
2. **`TemplatePreviewFixtures.tsx` & `MultiOutputPreview.tsx`:** Added `containerType: 'inline-size'` on `template-compositor-preview` so `Audience`, `Stage`, and `Stream` previews scale typography (`cqw`) and geometry proportionally to each card's width.
3. **`InteractiveBoxCanvas.tsx`, `RegionGeometryInspector.tsx`, `TextBoxInspector.tsx`:** Replaced text-heavy alignment/fit/snap buttons and H/V `<select>`s with `@phosphor-icons/react` icon toolbars, and converted `Opacity`, `Padding`, `Radius`, `Border`, `Line height`, and `Paragraph spacing` to range sliders with live numeric readouts.
4. **Tests:** Updated `tests/unit/components/DisplayTemplateEditor.test.tsx` (16 tests) and `tests/unit/components/DesignCanvas.test.tsx` (13 tests) — all 29 tests passing.
