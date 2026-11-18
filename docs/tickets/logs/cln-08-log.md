# CLN-08 — Make `LiveRenderer` + `cqw` sizing the single pixel-rendering core

## Completion Summary
- Updated `LiveRenderer.tsx` to respect `payload.profile?.backgroundMode` (`'transparent'`, `'black'`, `'chroma'`, `'custom'`, `'theme'`).
- Replaced the duplicate background/transition/`SlideStageContent` renderer in `StreamApp.tsx` with `<LiveRenderer>`, fixing Stream/NDI background rendering, Neat gradients, transitions, and `translationDisplay`.
- Forwarded `translationDisplay` through `StageApp.tsx` and `StageProfileCompositor.tsx`.
- Removed `compact` pixel-size overrides in `SlideStageContent.tsx` so `cqw` scales identically across Preview, Live, Audience, Stage, and Stream, and wired `template.safeArea` clamping into `regionBoxStyle`.
- Verified `npm run typecheck` and targeted Jest suites (`stageProfileCompositor.test.tsx`, `outputRenderGuards.test.ts`, `outputPayloads.test.ts`).

- **Blast radius:**
  - `src/renderer/src/components/workspace/LiveRenderer.tsx` (respect `profile.backgroundMode` `'transparent' | 'black' | 'chroma' | 'custom' | 'theme'`)
  - `src/renderer/src/StreamApp.tsx` (render `<LiveRenderer>` instead of duplicating background/transition/SlideStageContent logic)
  - `src/renderer/src/StageApp.tsx` & `src/renderer/src/components/stage/StageProfileCompositor.tsx` (forward `translationDisplay`)
  - `src/renderer/src/components/workspace/SlideStageContent.tsx` (use `cqw` units consistently regardless of `compact`, and apply `template.safeArea` clamping in `regionBoxStyle`)
- **Edge cases:**
  - `StreamApp` when `payload === null` keeps the existing placeholder; when `profile.backgroundMode === 'transparent'`, `LiveRenderer` root container uses `bg-transparent` instead of `bg-black`.
  - Check `tests/unit/slideStageContent.test.tsx` / `tests/unit/utils/outputRenderGuards.test.ts` for any `compact` font-size assertions.
- **Test plan:** `tests/unit/stageProfileCompositor.test.tsx`, `tests/unit/utils/outputRenderGuards.test.ts`, `tests/unit/utils/outputPayloads.test.ts`, `npm run typecheck`.
