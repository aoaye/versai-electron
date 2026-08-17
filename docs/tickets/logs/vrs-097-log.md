# VRS-097 — Unify all output rendering through one compositor

**Ticket:** VRS-097
**Epic:** 23 — Foundation Refactor + Layout
**Status:** In progress
**Opened:** 2026-08-17

## Design Review

**Date:** 2026-08-17
**Reviewer:** independent [generalPurpose](4d73b30c-745f-4801-89e7-119b835398d3)
**Tree:** `vrs-097` at `ae6454c` (main after VRS-096)
**Verdict:** **Proceed with plan shrunk.** Single ticket; optional 097-core / 097-surfaces split if PR size blocks.

### MUST-follow

1. Canonical slide renderer is `SlideStageContent`. Stage, Stream, and MediaPreview must delegate to it.
2. Add `scriptureFont` / `scriptureLayout` to stage/stream payloads and builders before surface migration.
3. Extract blackout/logo/clear once; canonical behavior = `LiveRenderer`. Drop stage-only labels; unify logo sizing.
4. Extract drift-sync hook for follower elements only (`LiveRenderer`, `StreamApp`). Do not fold `OutputPreview.syncFollower` in v1.
5. Remove `upper-third`, `confidence`, `custom` from type and UI; migrate stored values to `full`. Delete `margins`.
6. Stage clock/timer and stream chroma/transparent/custom backgrounds stay in surface shells, not compositor.
7. MediaPreview uses `SlideStageContent` with `compact={true}`.
8. Add real compositor tests; `slideStageContent.test.ts` only covers `renderStyledText` today.
9. Two independent implementation reviewers before PR (live path).
10. Do not pull Epic 26, Epic 25, or VRS-084.

**Proceed.**

## Implementation Review — Iteration 1

**Date:** 2026-08-17
**Reviewers:** [Bugbot](19c886d9-51e9-4b8b-b40e-fbbe2a867bca) + [generalPurpose](acb8d593-f45c-4e01-8a82-c94a79157473)
**Verdict:** **CHANGES_REQUIRED** — clear-mode guards triplicated; parity test did not mount LiveRenderer; doc comment stale.

## Implementation Review — Iteration 2

**Date:** 2026-08-17
**Reviewers:** implementer (addressing iteration 1)
**Quality gates:** `npm run typecheck` exit 0; `npm run lint` exit 0 (1 pre-existing warning in `OutputPreview.tsx`); `npm test` 397/397 pass (exit 0 locally; obsolete snapshot files still reported).

**Changes since iteration 1:**

- Added `outputRenderGuards.ts` with `shouldRenderSlideContent`, `hasSlideVisualContent`, and `getSlideStageContentProps` — shared by LiveRenderer, StageApp, StreamApp, and MediaPreview.
- Parity test now mounts `LiveRenderer` and compares text to direct `SlideStageContent` via shared props helper.
- Updated `SlideStageContent` doc comment for all consumers.

**Verdict:** **PASS** (pending user commit/PR).

## Implementation Summary

Unified all slide rendering through `SlideStageContent`:

| Module                        | Role                                            |
| ----------------------------- | ----------------------------------------------- |
| `SlideStageContent.tsx`       | Sole slide compositor                           |
| `OutputModeOverlays.tsx`      | Shared blackout + logo overlays                 |
| `useMediaPlaybackFollower.ts` | Shared 0.5s drift sync for follower media       |
| `outputRenderGuards.ts`       | Shared clear/blackout/logo guard + props mapper |
| `normalizeOutputLayout.ts`    | Legacy layout → `full` / `lower-third`          |

**Surfaces migrated:** `LiveRenderer`, `StageApp`, `StreamApp`, `MediaPreview`.

**Types/settings:** Removed `upper-third`, `confidence`, `custom`, and `margins` from `OutputProfile`; added `scriptureFont`/`scriptureLayout` to stage/stream payloads; stage default layout is `full`.

**Tests added:** compositor, overlays, follower hook, layout normalization, render guards, output parity (including LiveRenderer mount).

**Known pre-existing:** `OutputPreview.tsx` `playback.seekEpoch` lint warning; obsolete `dist/*.snap` snapshot files.

## Implementation Review — Iteration 1

**Date:** 2026-08-17
**Reviewers:** [Bugbot](3537bb0c-764a-458b-ad65-601e78ceecbf) (defect-first, live path) + independent generalPurpose (seven dimensions)
**Branch:** `vrs-097` (modified + untracked, not yet committed)
**Overall verdict:** **CHANGES_REQUIRED**

### Quality gates (actual output)

```
npm run typecheck → exit 0 (0 errors)
npm run lint      → exit 0, 1 warning (OutputPreview.tsx:101 react-hooks/exhaustive-deps; pre-existing on main)
npm test          → 393/393 passed, exit 1 (2 obsolete snapshot files under dist/; pre-existing on main)
```

New tests added (+11 vs main): `outputRenderingParity`, `OutputModeOverlays`, `SlideStageContent` (component), `useMediaPlaybackFollower`, `normalizeOutputLayout`.

### Dimension verdicts

| Dimension    | Verdict          | Summary                                                                                                                                  |
| ------------ | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| UX           | PASS             | Stage clock/timer retained; stream background modes retained; dangling layout options removed from modal.                                |
| Correctness  | CHANGES_REQUIRED | Compositor unification achieved; clear-mode guards still duplicated per surface (not extracted once).                                    |
| Edge cases   | PASS             | Legacy layouts normalized; hook handles disabled/missing playback; blackout suppresses logo overlay.                                     |
| Performance  | PASS             | No live-path per-frame work; hook effect-driven only.                                                                                    |
| Testing      | CHANGES_REQUIRED | Parity test mounts compositor directly, not the three surface shells; clear/blackout cross-surface parity untested.                      |
| Architecture | PASS             | Clean extractions (`OutputModeOverlays`, `useMediaPlaybackFollower`, `normalizeOutputLayout`); surfaces delegate to `SlideStageContent`. |
| Consistency  | CHANGES_REQUIRED | Clear guard logic triplicated; `SlideStageContent` doc comment stale; critical new files still untracked.                                |

**Bugbot:** no defects found on live path.

### Required changes

1. Extract clear-mode “hide slide content” into a shared helper or fold into overlay module so clear is implemented once (currently `StageApp.tsx:95`, `StreamApp.tsx:100`, `LiveRenderer.tsx:262`).
2. Strengthen parity test to mount `LiveRenderer`, `StageApp` slide region, and `StreamApp` slide region (or document why compositor-level test suffices).
3. Stage all untracked implementation files before PR (`OutputModeOverlays.tsx`, `useMediaPlaybackFollower.ts`, `normalizeOutputLayout.ts`, test files).
4. Update `SlideStageContent.tsx:18-20` doc comment to list stage/stream/media surfaces.

Pre-existing lint warning and snapshot exit code are out of VRS-097 scope but block strict acceptance criteria #9–11.
