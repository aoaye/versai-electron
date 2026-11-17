### CLN-10 — Unify text measurement & interactive box canvas

**Epic:** Consolidation & Clean-up (Wave 3)
**Status:** Not started
**Blocked by:** CLN-08
**Blocks:** None

### Background

Three incompatible text measurement/overflow engines exist (`authoredOverflow.ts` 0.55\*pt heuristic with no-op padding, `scriptureSlidesWithDisplayFit.ts` unstyled plain-text measurement, and `StageProfileCompositor.tsx` static CSS `min(..., 8vw)`). Meanwhile `DisplayRegionCanvas.tsx` (521 lines) duplicates ~80% of `DesignCanvas.tsx` (579 lines), `StageProfileEditor.tsx` lacks pointer drag/resize/snap and style controls, and `SlideEditor.tsx`/`SlideDeckEditor.tsx` render bespoke thumbnails.

### Proposal

- Standardize text measurement on `createDomTextMeasurer` with real region geometry.
- Extract a shared `<InteractiveBoxCanvas>` shell for `DesignCanvas`, `DisplayRegionCanvas`, and `StageProfileEditor`, and use `SlideStageContent` for thumbnails.

### Acceptance criteria

- [ ] `DesignCanvas`, `DisplayRegionCanvas`, and `StageProfileEditor` share `<InteractiveBoxCanvas>`.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit tests pass.
