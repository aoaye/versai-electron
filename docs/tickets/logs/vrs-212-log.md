## Design Review

**Date:** 2026-09-02  
**Verdict:** Proceed

### Blast radius

| Area     | Files                                                                                                                                      |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Shared   | `slideGrouping.ts`, `projectionSlides.ts`, `evaluateSlideGroupingProposal.ts`, `applySlideGroupingProposal.ts`, `types.ts`, editor command |
| Renderer | `useSlideGroupingProposal.ts`, `SlideGroupingReviewDialog.tsx`, `SongEditor.tsx`                                                           |
| Tests    | `applySlideGroupingProposal.test.ts`, `structuredGeneration.test.ts`, `songEditorCommands.test.ts`                                         |

### Interface proposal

- `projectionSlideGroups` on `PersistedSongStructure` (source span IDs only)
- `evaluateSlideGroupingProposal` re-runs `fitGeneratedSlideGroup` on proposed slide texts
- `apply_projection_slide_groups` single undo command
- Coach UI mirrors VRS-211 review flow

### Test plan

Unit tests for forbidden fit fields, remeasure rejection, apply/undo, no-valid-solution state.

## Implementation review

**Date:** 2026-09-02  
**Verdict:** PASS (quality gates)

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 283 suites passed (1889 tests)

## Completion summary

Added an optional **Coach projection** flow in Song Editor that mirrors VRS-211: structured-generation `slide-grouping` task → schema validation → `evaluateSlideGroupingProposal` remeasure via `fitGeneratedSlideGroup` → review dialog → single `apply_projection_slide_groups` undo command.

**Shared:** Hardened `slideGrouping.ts` validator (reason codes, forbidden fit/font fields, duplicate-span checks). Added `projectionSlideGroups` on `PersistedSongStructure`, `projectionSlides.ts` helpers, `evaluateSlideGroupingProposal`, `applySlideGroupingProposal`, and extended `buildSourceDocumentFromEditor.ts` for structure fingerprints.

**Renderer:** `useSlideGroupingProposal` hook (DOM measurer + IPC run), `SlideGroupingReviewDialog` with baseline vs proposed slide counts and overflow rejection messaging, wired into `SongEditor.tsx`.

**Tests:** `applySlideGroupingProposal.test.ts`, extended `structuredGeneration.test.ts` and `songEditorCommands.test.ts` (undo apply, overflow rejection, forbidden fields).

**Note:** Accepting stores groups on canonical structure only; Preview/Live are not auto-updated (same contract as VRS-211 structure apply). `buildProjectionSlidesFromStructure` is available for future preview wiring when structure-aware slide build lands.
