# CLN-08 — Make `LiveRenderer` + `cqw` sizing the single pixel-rendering core

## Design Review

- **Blast radius:**
  - `src/renderer/src/components/workspace/LiveRenderer.tsx` (respect `profile.backgroundMode` `'transparent' | 'black' | 'chroma' | 'custom' | 'theme'`)
  - `src/renderer/src/StreamApp.tsx` (render `<LiveRenderer>` instead of duplicating background/transition/SlideStageContent logic)
  - `src/renderer/src/StageApp.tsx`, `src/renderer/src/components/stage/StageProfileCompositor.tsx`, `src/shared/stageProfiles/selectors.ts` (forward and apply `translationDisplay`)
  - `src/renderer/src/components/workspace/SlideStageContent.tsx` & `src/renderer/src/utils/slideStageStyles.ts` (use `cqw` units consistently regardless of `compact`, and apply `template.safeArea` clamping in `regionBoxStyle`)
- **Edge cases:**
  - `StreamApp` when `payload === null` keeps the standby placeholder; when `profile.backgroundMode === 'transparent'`, `LiveRenderer` root container uses `bg-transparent`.
  - `template.aspectPolicy` (`letterbox`/`crop`) deferred to `CLN-09` (where `outputAspects` is populated in `syncOutputPayloads.ts`).

## Implementation Review

- **Iteration 1 (`CHANGES_REQUIRED`):** Independent reviewer (`610fc4ab`) flagged remaining `compact` px/vw overrides in `renderLegacyLayout` and `LiveRenderer` timer, `translationDisplay` missing in `selectors.ts`, `aspectPolicy` scope, and missing unit tests.
- **Resolution:** Removed all remaining `compact` px/vw overrides (`SlideStageContent.tsx`, `LiveRenderer.tsx`), added `translationDisplay` to `StageSelectorContext` (`selectors.ts`), extracted `slideStageStyles.ts` for `react-refresh/only-export-components`, scoped `aspectPolicy` out to `CLN-09`, and added unit tests in `slideStageContent.test.tsx` and `outputRenderGuards.test.ts`.
- **Iteration 2 (`PASS`):** Independent reviewer (`20764662`) returned **PASS** across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`).

## Completion Summary

- Unified pixel rendering on `<LiveRenderer>` + `<SlideStageContent>` + `slideStageStyles.ts` with `cqw` container-query sizing across Preview, Live, Audience, Stream/NDI, and Stage.
- **Quality gates:** `npm run typecheck` (0 errors), `npm run lint` (0 errors, 1 pre-existing warning in `App.tsx`), Jest 5/5 suites (**33/33 tests** passed: `slideStageContent.test.tsx`, `outputRenderGuards.test.ts`, `stageProfileCompositor.test.tsx`, `outputPayloads.test.ts`, `stageProfiles.test.ts`).
