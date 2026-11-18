### CLN-08 — Make `LiveRenderer` + `cqw` sizing the single pixel-rendering core

**Epic:** Consolidation & Clean-up (Wave 3)
**Status:** Complete
**Blocked by:** CLN-06
**Blocks:** CLN-09, CLN-10

### Background

1. `SlideStageContent.tsx:148-162` overrides `cqw` sizing with `Math.max(6, pt * 0.2)px` when `compact=true` (Operator Preview/Live), breaking WYSIWYG vs Audience.
2. `StreamApp.tsx` (also used for NDI) bypasses `LiveRenderer`: it ignores `slide.backgroundType`, `template.background`, `translationDisplay`, and passes Neat gradient names to `getMediaUrl()` (rendering broken `local-file://` URLs).
3. `StageApp.tsx` and `StageProfileCompositor.tsx` ignore `translationDisplay`.
4. `SlideStageContent` ignores `template.safeArea` and `aspectPolicy` (`letterbox`/`crop`), and `syncOutputPayloads.ts` never populates `outputAspects`.

### Proposal

- Remove `compact` pixel-size overrides in `SlideStageContent` / `ScriptureSlideBody` / `LiveRenderer` and use `cqw`/`cqh` everywhere.
- Render `LiveRenderer` inside `StreamApp` (honoring `profile.backgroundMode`, `template.background`, `slide.backgroundType`, and `translationDisplay`).
- Pass `translationDisplay` to `StageApp` and `selectors.ts`; wire `template.safeArea` and `aspectPolicy` into `SlideStageContent`.

### Acceptance criteria

- [ ] Operator Preview/Live, Audience, Stream/NDI, and Stage render identical proportions, backgrounds, and `translationDisplay`.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit tests pass.

### Out of scope

- `template.aspectPolicy` (`letterbox`/`crop`) output aspect mapping (deferred to `CLN-09` where `outputAspects` is populated in `syncOutputPayloads.ts`).
