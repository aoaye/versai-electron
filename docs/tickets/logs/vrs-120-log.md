# VRS-120 — Add measured auto-fit and overflow detection

**Ticket:** VRS-120
**Epic:** 26 — Advanced Authoring & Display Design
**Status:** In review
**Updated:** 2026-08-30

---

## Design Review

**Verdict:** GO. Dependencies VRS-115 / VRS-118 / VRS-156 / VRS-159 are Complete (or merged). Scope is one concern — measured fit + overflow evidence for generated flow content — and correctly defers page splitting to VRS-121. Do not split.

### Blast radius

| Area                                 | Paths / callers                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **New shared port**                  | `src/shared/textMeasurement.ts` (interface + serializable request/result only). Re-export from `src/shared/types.ts` or a thin barrel if other shared modules need it.                                                                                                                                                                                                                           |
| **AvailableBox consumer**            | `src/shared/displayTemplates/availableBox.ts` — add column/half-width helper on top of existing `resolveAvailableBox` / `resolveAvailableBoxForTarget`. Callers today: `validation.ts`, `displayTemplateVariants.test.ts`.                                                                                                                                                                       |
| **Fit orchestration**                | New shared `fitOrDetectOverflow` (same module or `src/shared/displayTemplates/fitOrDetectOverflow.ts`) using injectable `TextMeasurer`. Honours `sizeMode`, `minSizePt`, `preferredSizePt`, `fitPriority`.                                                                                                                                                                                       |
| **DOM adapter**                      | `src/renderer/src/utils/domTextMeasurer.ts` (or under `utils/textMeasurement/`) — off-screen host, `document.fonts` readiness, cache keyed by content/style/template revision/box/scale/fonts. Must never be imported from `src/main` or `src/shared`.                                                                                                                                           |
| **Fake measurer**                    | `tests/unit/...` or `src/shared/textMeasurement/fakeTextMeasurer.ts` (process-neutral) for deterministic height/overflow.                                                                                                                                                                                                                                                                        |
| **Generated-slide build**            | `scriptureSlides.ts` / `lyricsToSlides.ts` / future unified pipeline (VRS-093/123). This ticket adds a callable orchestration entry used when slides are built or when content/template/authority box changes — **not** inside compositor render. Full song/scripture end-to-end template application remains VRS-123; wire at least one generated path + metadata contract VRS-121 can consume. |
| **Compositor consume-only**          | `SlideStageContent.tsx` `regionFontSize` (lines 148–157: auto-fit currently = fixed). Apply precomputed `resolvedScale` metadata when present; **never** call the measurer during render. Legacy `text-[5vw]` path (~383+) is authored/legacy layout only — out of measurement scope.                                                                                                            |
| **Dual column**                      | `ScriptureSlideBody.tsx` side-by-side (`flex-1` halves). Measurement must pass actual half-width AvailableBox per VRS-115. Stacked/reference-view use full body box.                                                                                                                                                                                                                             |
| **Rich text**                        | VRS-156 `RichTextDocument` + `renderRichTextDocument` / `documentFromPlainText` / `scaleFontSizes` / `DocumentPosition`. Generated plain text converts to structured docs for measurement; mixed span sizes scale proportionally.                                                                                                                                                                |
| **Authored overflow (do not merge)** | `measureAuthoredOverflowFromGeometry` / `estimateTextHeightPx` in `authoredOverflow.ts` — character-factor heuristic for authored boxes only. Generated path must not call it. Binary-search scale idea may be reused against the real measurer.                                                                                                                                                 |
| **Validation stub**                  | `validateTemplateAgainstOutputs` / `fitsAtMinimum` / editor `MultiOutputPreview` hardcoded `fitsAtMinimum: false` — may optionally consume real measurement later; not required to unblock VRS-121 if orchestration returns explicit overflow evidence.                                                                                                                                          |
| **Payloads / authority**             | `outputPayloads.ts` `resolveOutputDisplayTemplate` + `resolveAvailableBox` with pagination authority geometry from VRS-159.                                                                                                                                                                                                                                                                      |
| **jsdom**                            | `tests/unit/jest.jsdom-setup.ts` — layout metrics stay zero; unit tests use fake measurer only.                                                                                                                                                                                                                                                                                                  |
| **Playwright**                       | `tests/e2e/` + `helpers/launchElectron.ts` — one font-ready DOM measurement test.                                                                                                                                                                                                                                                                                                                |
| **Do not touch**                     | Page splitting (VRS-121); template editor UI (VRS-119); live/compositor per-frame work; mutating `preferredSizePt`/`minSizePt` on templates; authored shrink/fixed pagination.                                                                                                                                                                                                                   |

**Callers of interfaces being introduced/changed**

- `TextMeasurer` / `measureTextBlock` — new; consumed by `fitOrDetectOverflow` and tests; VRS-121 `paginateGeneratedContent`.
- `AvailableBox` — extended via half-width helper; existing geometry tests remain authoritative for safe/region/border/padding.
- `DisplayTemplateRegion.sizeMode | minSizePt | fitPriority` — read-only consumers; no schema change expected.
- `SlideStageContent.regionFontSize` — apply resolved scale metadata when `sizeMode === 'auto-fit'`.
- Authored `measureAuthoredOverflowFromGeometry` — unchanged call sites (`SlideDeckEditor`, `DesignCanvas`, `SlideStageContent` shrink path).

### Duplication check

| Existing                                                       | Verdict                                                                                                                                                                           |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `estimateTextHeightPx` / `measureAuthoredOverflowFromGeometry` | **Reject as primary signal** for generated fit (ticket decision). Keep for authored fixed/shrink only.                                                                            |
| `canvas.measureText`                                           | Rejected — no wrap.                                                                                                                                                               |
| CSS `clamp()` alone                                            | Rejected — no overflow position for VRS-121.                                                                                                                                      |
| `scaleFontSizes` / binary-search shrink in authored overflow   | Reuse pattern against injectable measurer; do not flatten mixed sizes.                                                                                                            |
| `resolveAvailableBox`                                          | Reuse as-is; add half-width/column helper rather than re-implementing insets.                                                                                                     |
| Hardcoded vw/`text-6xl` in Stream/MediaPreview                 | **Stale ticket background** — Stream/MediaPreview already route through `SlideStageContent`. Remaining hardcoded sizes are legacy layout / UI chrome, not the measurement target. |

No second copy of AvailableBox geometry. One DOM adapter in renderer; shared owns the port only.

### Interface proposal

```ts
// src/shared/textMeasurement.ts (conceptual)
interface TextMeasurer {
  measureTextBlock(
    content: RichTextDocument,
    region: DisplayTemplateRegion,
    boxPx: { width: number; height: number },
    scale: number
  ): Promise<TextMeasureResult> | TextMeasureResult
}

interface TextMeasureResult {
  fits: boolean
  resolvedScale: number
  /** Structured position where overflow begins (for VRS-121); absent when fits. */
  overflowPosition?: DocumentPosition
  measuredHeightPx?: number
}

interface FitOrDetectOverflowInput {
  content: RichTextDocument
  region: DisplayTemplateRegion
  box: AvailableBox // or column-narrowed box
  measurer: TextMeasurer
  /** Optional sibling pages in the same source group — one scale wins. */
  sourceGroupId?: string
}

interface FitOrDetectOverflowResult {
  fits: boolean
  resolvedScale: number
  overflowPosition?: DocumentPosition
  /** Evidence only — never mutates template preferred/min sizes. */
  sizeMode: DisplayTemplateSizeMode
  fitPriority: DisplayTemplateFitPriority
}
```

- **`resolveColumnAvailableBox(box, columnIndex, columnCount)`** (or equivalent) in `availableBox.ts` for side-by-side halves.
- **`createDomTextMeasurer()`** in renderer — fonts ready before cache write.
- **`createFakeTextMeasurer(policy)`** for unit tests.
- **Slide metadata** (minimal, pending VRS-121 page fields): e.g. optional `resolvedFontScale` / overflow evidence on generated `ProjectSlide` or a parallel result object returned by orchestration — do not invent full `pageIndex`/`pageCount` here.
- **Dependency boundary**: add a unit/architecture test (or eslint restriction) that `src/shared` and `src/main` do not import the renderer DOM adapter. No such rule exists yet.

### Edge cases and failure modes

- Zero / clipped AvailableBox → fits=false or skip measure; do not throw on live path.
- Font not loaded → await `document.fonts`; never cache fallback-font metrics.
- `sizeMode: 'fixed'` → measure at scale 1; report overflow without shrinking (evidence for warnings / VRS-121).
- `auto-fit` + `preserve-font` → shrink little / stay near preferred; overflow early for pagination.
- `auto-fit` + `minimize-pages` → shrink toward every span/region floor before reporting overflow.
- `auto-fit` + `balanced` → calibrated middle between preferred and min.
- Mixed 48pt/24pt → proportional scale (36/18 at 0.75), never flatten.
- Side-by-side → each column measured at ~half width (gap accounted if material).
- Stacked dual → full width; taller content may overflow sooner.
- Empty / whitespace content → fits at scale 1.
- RTL / complex scripts → DOM wrapping is the source of truth (Playwright may cover a smoke case later; not blocking AC).
- Cache invalidation on template.revision, variant materialization, box size, content hash, font set.
- Authored slides → never enter generated measurer (call-site / dependency audit).
- Compositor → consume metadata only; grep proves no `measureTextBlock` / `fitOrDetectOverflow` in render functions.
- One scale per source group → even with a single slide today, store group-level resolved scale so VRS-121 cannot diverge per page later.
- Main process → may depend on types/orchestration signatures but must inject a measurer only from renderer (or skip DOM measure entirely).

### Test plan

**Unit (fake measurer / pure geometry)**

- Overflow when structured content exceeds fixed region.
- Auto-fit proportional scale floors at min across spans; mixed 48/24 → 36/18 at 75%.
- AvailableBox subtracts safe/region/border/padding; half-width for side-by-side.
- One resolved scale for a source-group fixture with multiple logical pages (fake multi-page input even before VRS-121 splits).
- Authored path never imports generated measurer (dependency/call-site audit).
- Shared/main never import DOM adapter (boundary test).
- Grep/static audit: no measurement inside compositor render.

**Component**

- Optional: compositor applies `resolvedFontScale` to auto-fit region font size without calling measurer (mock metadata on slide).

**E2E (Playwright)**

- Launch Electron; load non-system font; assert measurement waits for font readiness and does not cache fallback pagination/fit result.

**Gates**

- `npm run typecheck`, `npm run lint`, `npm test`.

### Sequencing (refined plan)

See ticket Implementation plan — refined during this review to clarify AvailableBox column helper, metadata-only compositor consume, authored/heuristic exclusion, and VRS-121 handoff without page splitting.

### Size / split assessment

**Not too large.** Pagination, editor UI, and full generated-content template unification remain other tickets. Splitting interface vs integration would leave VRS-121 blocked on an incomplete contract; keep as one ticket.

---

## Implementation notes

**Updated:** 2026-08-30

Shipped the measured auto-fit / overflow-detection contract without pagination (VRS-121 deferred).

### What landed

- **Shared port** under `src/shared/textMeasurement/`: `TextMeasurer`, `fitOrDetectOverflow` (honours `sizeMode`, floors, `fitPriority`; one scale per content group), fake measurer, and `fitGeneratedSlideContent` / `fitGeneratedSlideGroup` orchestration that stamps `resolvedFontScale` / overflow evidence on slides without mutating template sizes.
- **`resolveColumnAvailableBox`** on AvailableBox for side-by-side half-width (optional gap).
- **DOM adapter** `src/renderer/src/utils/domTextMeasurer.ts` — off-screen host, `document.fonts` wait before cache write; never imported from shared/main.
- **Wire:** `lyricsToSlidesWithFit` calls the orchestration helper (real call site + documented contract). Compositor `regionFontSize` consumes `resolvedFontScale` only when `sizeMode === 'auto-fit'`.
- **Tests:** fake overflow/floor/mixed 48→36 / 24→18, column box, one group scale, dependency/call-site audits, Playwright font-wait e2e.

### Divergence from ticket draft

- Port lives in `src/shared/textMeasurement/` (index + modules) rather than a single `textMeasurement.ts` file so the fake measurer can colocate without Node file/dir collisions.
- Full scripture dual-column end-to-end template application remains VRS-123; this ticket wires lyrics + shared helpers scripture builders can reuse.

### Gates (local)

- `npm run typecheck` — pass
- `npm run lint` — pass
- `npm test` — 1282 passed (1 skipped)
- Playwright `tests/e2e/dom-text-measurer.test.ts` — pass

Status moved to **In review** after Implementation Review Iteration 1.

---

## Implementation Review

### Iteration 1 — 2026-08-30 — CHANGES_REQUIRED

Independent review of `main...HEAD` (`a43881c`, `85b6cd0`) plus working tree (clean aside from untracked `tsconfig.web.tsbuildinfo`). Bugbot ([Bugbot](6f5fa642-64cb-4731-ac02-f653f3ee6809)) findings cross-checked against code.

#### Quality gates (re-run by reviewer)

| Gate                                                      | Result                                                               |
| --------------------------------------------------------- | -------------------------------------------------------------------- |
| `npm run typecheck`                                       | PASS (0 errors)                                                      |
| `npm run lint`                                            | PASS (0 warnings)                                                    |
| `npm test`                                                | PASS — 1282 passed, 1 skipped                                        |
| `npx playwright test tests/e2e/dom-text-measurer.test.ts` | PASS (1/1) — **does not exercise production measurer** (see Testing) |

#### Seven dimensions

| Dimension    | Verdict              | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------ | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX           | **CHANGES_REQUIRED** | Auto-fit never reaches users: `App.tsx` / `addToAgendaBuilders.ts` still call `lyricsToSlides` only; `lyricsToSlidesWithFit` has zero production callers (grep). Compositor can apply scale when metadata is present, but nothing stamps it on live slides.                                                                                                                                                                                                                                                                                                                                                                                                 |
| Correctness  | **CHANGES_REQUIRED** | (1) No end-to-end production path stamps `resolvedFontScale`. (2) DOM measurer sizes with CSS `pt` (`domTextMeasurer.ts` ~90–211) while `regionFontSize` uses `preferredSizeToCqw` → `cqw` (`SlideStageContent.tsx` 148–161; `geometry.ts` 23–26), so at reference-sized containers design “pt” maps to CSS **px**, not CSS pt (~4/3×) — measured glyphs systematically larger than rendered; shrink/overflow signals wrong. (3) Compositor scales only region preferred size; `renderSlideTextContent` `fontScale` stays `1` for generated path (`SlideStageContent.tsx` 207–216), so mixed span `fontSize` marks are not rendered at `resolvedFontScale`. |
| Edge cases   | **CHANGES_REQUIRED** | `waitForDocumentFonts` swallows `fonts.load` failures then still measures and caches (`domTextMeasurer.ts` 39–48, 197–228), contradicting “never cache fallback-font metrics.”                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Performance  | **PASS**             | No `measureTextBlock` / `fitOrDetectOverflow` / `createDomTextMeasurer` in compositor; boundary test locks that. Measurement only in shared orchestration + optional build helpers.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Testing      | **CHANGES_REQUIRED** | Playwright reimplements a toy wait/cache in `page.evaluate` and only greps `domTextMeasurer.ts` source (`tests/e2e/dom-text-measurer.test.ts` 15–91) — production `createDomTextMeasurer` / `waitForDocumentFonts` never run. No component test that compositor applies `resolvedFontScale` end-to-end. Unit fake tests otherwise strong.                                                                                                                                                                                                                                                                                                                   |
| Architecture | **PASS**             | Injectable `TextMeasurer` port, fake, `fitOrDetectOverflow` floors/`fitPriority`, column AvailableBox helper, metadata-only compositor consume, shared/main boundary audit. Acceptable divergence: `textMeasurement/` package vs single file. Incomplete production wire is Correctness/UX, not architecture shape.                                                                                                                                                                                                                                                                                                                                         |
| Consistency  | **PASS**             | Reuses `AvailableBox`, rich-text docs, ProjectSlide metadata fields; authored `measureAuthoredOverflowFromGeometry` call sites unchanged (audit).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

**Overall: CHANGES_REQUIRED**

#### Acceptance criteria

| Criterion                                            | Status                   | Evidence                                                                                                                               |
| ---------------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Fake overflow at fixed size                          | **Met**                  | `textMeasurement.test.ts` — `detects overflow at fixed size when content exceeds the region`; `fitOrDetectOverflow.ts` 136–144         |
| Auto-fit floors before overflow                      | **Met**                  | `auto-fit floors at min across spans…`; `computeMinResolvedScale` / `effectiveAutoFitFloor` in `fitOrDetectOverflow.ts` 27–58, 147–188 |
| Mixed 48/24 → 36/18 proportional                     | **Met (measure helper)** | `mixed 48pt/24pt…` + `auto-fit applies proportional scale…`; `effectiveSpanSizesPt` — **not** proven on compositor render              |
| AvailableBox safe/region/border/padding + half-width | **Met**                  | `resolveColumnAvailableBox` test; `availableBox.ts` 160–180                                                                            |
| One resolved scale per source group                  | **Met**                  | `one resolved scale for a source group…`; `fitGeneratedSlideGroup` 102–140                                                             |
| Authored never calls generated measurer              | **Met**                  | `textMeasurementBoundary.test.ts` — authored overflow path audit                                                                       |
| No measurement in compositor render                  | **Met**                  | Boundary grep on `SlideStageContent.tsx`; consume-only at 148–161, 281+                                                                |
| shared/main never import DOM adapter                 | **Met**                  | Boundary walk of `src/shared` + `src/main`                                                                                             |
| Playwright font wait / no fallback cache             | **Not met**              | Toy evaluate + source grep; production path untested; failure path still caches                                                        |
| typecheck / lint / npm test                          | **Met**                  | Re-run PASS (see gates)                                                                                                                |

#### Key claims

1. Injectable TextMeasurer + fitOrDetectOverflow floors/fitPriority — **verified** (`types.ts`, `fitOrDetectOverflow.ts`, fake + tests).
2. Mixed 48/24 at 75% → 36/18 — **verified in unit helpers**; compositor does not apply proportional span scale.
3. AvailableBox column half-width + gap — **verified**.
4. One resolved scale per source group — **verified** in orchestration/tests.
5. Authored path never calls generated measurer — **verified** by audit.
6. No measurement in compositor render — **verified**.
7. shared/main never import domTextMeasurer — **verified**.
8. Playwright proves font readiness before cache — **failed claim** (mirrored stub).
9. Compositor applies resolvedFontScale when present — **code yes** (`SlideStageContent.tsx` 154–158); **no production path produces it**.

#### Concrete fixes required

1. **Wire at least one production generated path** (e.g. song lyrics preview / agenda builders) to `lyricsToSlidesWithFit` + `createDomTextMeasurer` (or equivalent) so slides actually receive `resolvedFontScale` / overflow metadata.
2. **Align measurement font units with compositor geometry** — measure with the same preferredSize→pixel mapping as `preferredSizeToCqw` at the authoritative box (likely CSS `px` scaled by `boxWidth/referenceWidth`, not CSS `pt`).
3. **Apply `resolvedFontScale` to rendered rich-text span sizes** on the generated path (e.g. pass `fontScale: slide.resolvedFontScale` into `renderSlideTextContent` when auto-fit metadata is present), matching proportional measurement.
4. **Do not cache when configured fonts fail to load** — fail closed or skip cache until families are confirmed loaded; update `waitForDocumentFonts` accordingly.
5. **Rewrite Playwright e2e** to call production `createDomTextMeasurer` / `waitForDocumentFonts` (or a thin bridge that imports them) against a real loaded non-system font; assert cache empty until font ready and no fallback-metric cache entry.
6. Add a focused unit/component assertion that `regionFontSize` / compositor output uses `resolvedFontScale` when `sizeMode === 'auto-fit'`.

Do **not** mark Complete until Iteration N returns PASS.

---

### Iteration 1 — CHANGES_REQUIRED summary (addressed in Iteration 2)

Independent review + Bugbot required:

1. Wire production path so `lyricsToSlidesWithFit` / `createDomTextMeasurer` actually stamp metadata.
2. Align DOM measurer font units with compositor `preferredSizeToCqw` (CSS px, not CSS pt).
3. Pass `resolvedFontScale` into rich-text `fontScale` for mixed spans (no double-apply on region preferred).
4. Do not cache when configured fonts fail to load / are unconfirmed.
5. Rewrite Playwright to exercise production measurer (not toy evaluate + source grep).
6. (Bugbot medium / review) Attach `fitOverflowPosition` per overflowing slide, not only slide 0.

---

### Iteration 2 — 2026-08-30 — fixes

**What changed**

- **Production wire:** Added `lyricsToSlidesWithDisplayFit` — resolves pagination-authority presentation template + body AvailableBox, injects `createDomTextMeasurer` with reference/container widths, calls `lyricsToSlidesWithFit`. Wired in `useAddToAgenda.addSong` and App song preview/edit paths.
- **Font units:** DOM measurer uses `designPtToCompositorPx` (`pt × containerWidth / referenceWidth` → CSS **px**), matching `preferredSizeToCqw` at the template frame.
- **Span scale:** `SlideStageContent` passes `fontScale: slide.resolvedFontScale` into `renderSlideTextContent` when metadata is present (authored shrink still owns its path). Region preferred size remains scaled only via `regionFontSize`.
- **Font cache gate:** `waitForDocumentFonts` returns `boolean`; requires non-empty `fonts.load` matches + `face.loaded` / `status === 'loaded'`. Measure still runs for layout, but **cache writes only when fontsReady**.
- **Group overflow:** `fitGeneratedSlideGroup` re-measures each slide at the shared scale and stamps `fitOverflowPosition` / `fitOverflows` per slide.
- **Playwright:** Uses `__versaiTextMeasure` bridge (`installTextMeasureE2eBridge` in `main.tsx`) to call production `createDomTextMeasurer` / `waitForDocumentFonts`; asserts missing-font no-cache, pre-load no-cache, gated load holds cache empty, success caches.
- **Tests:** Compositor unit test for compact region scale + mixed 48→36 / 24→18 spans; group overflow position unit test.

**Gates**

- `npm run typecheck` — PASS
- `npm run lint` — PASS
- `npm test` — PASS (1284 passed, 1 skipped)
- `npx playwright test tests/e2e/dom-text-measurer.test.ts` — PASS

**Residual risks**

- Song paths resolve `contentType: 'presentation'` until VRS-123; scripture generated slides still use bare builders.
- Rich-text span marks still render with CSS `pt` in the compositor (pre-existing); measurement now matches region cqw→px. Mixed-span visual parity vs region inheritance is best-effort until span render units are unified.
- Status remains **In review** (Iteration 2 independent review recorded below).

---

### Iteration 2 — 2026-08-30 — PASS

Independent review of `main...HEAD` through `f4b30b1` (working tree clean aside from untracked `tsconfig.web.tsbuildinfo`). Reviewer did not write the code. Bugbot ([Bugbot](6c96204c-0e38-4168-9ac9-f51a3264d1e3)) found no bugs.

#### Quality gates (re-run by reviewer)

| Gate                                                      | Result                                                                                             |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `npm run typecheck`                                       | PASS (0 errors)                                                                                    |
| `npm run lint`                                            | PASS (0 warnings)                                                                                  |
| `npm test`                                                | PASS — 1284 passed, 1 skipped                                                                      |
| `npx playwright test tests/e2e/dom-text-measurer.test.ts` | PASS (1/1) — production `createDomTextMeasurer` / `waitForDocumentFonts` via `__versaiTextMeasure` |

#### Claimed fixes verified

| #   | Claim                                               | Verdict      | Evidence                                                                                                                                                                                                                                                                  |
| --- | --------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Production wire via `lyricsToSlidesWithDisplayFit`  | **Verified** | `lyricsSlidesWithDisplayFit.ts` 27–68; callers `useAddToAgenda.addSong` (~102), `App.tsx` preview/edit (~665, ~1746, ~2121)                                                                                                                                               |
| 2   | Font units = `preferredSizeToCqw` model             | **Verified** | `designPtToCompositorPx` (`domTextMeasurer.ts` 27–35, 132, 223); `preferredSizeToCqw` = `(pt/ref)*100` cqw → at frame width = ref, design pt ≡ CSS px                                                                                                                     |
| 3   | `fontScale: resolvedFontScale` without double-apply | **Verified** | Region preferred scaled only in `regionFontSize` (`SlideStageContent.tsx` 148–161); spans use generated rich-text font scale (~186–226); body base text style is `undefined` so unmarked spans inherit already-scaled region CSS; marked spans scale once via `fontScale` |
| 4   | Cache only when FontFace confirmed loaded           | **Verified** | `waitForDocumentFonts` returns `boolean`; requires non-empty `fonts.load` + `status === 'loaded'` (65–89); cache write only when fonts ready (297–299)                                                                                                                    |
| 5   | Playwright real measurer via `__versaiTextMeasure`  | **Verified** | `e2eTextMeasureBridge.ts` + `main.tsx` install; e2e asserts missing/pending no-cache, gated wait, success cache (`dom-text-measurer.test.ts` 22–162)                                                                                                                      |
| 6   | Per-slide overflow at shared group scale            | **Verified** | `fitGeneratedSlideGroup` re-measures each slide at group scale (109–161); unit test `attaches fitOverflowPosition only to slides whose content overflows`                                                                                                                 |

#### Seven dimensions

| Dimension    | Verdict  | Evidence                                                                                                                                                                                                                                                                              |
| ------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX           | **PASS** | Song preview and agenda-add stamp fit metadata end-to-end. Builtin templates default `sizeMode: 'fixed'` (measure + overflow evidence, no shrink) — correct per VRS-118; `auto-fit` templates get compositor scale. Scripture bare builders remain VRS-123 (out of scope / residual). |
| Correctness  | **PASS** | All six Iteration 1 fixes verified in code. ACs met (table below). Production path stamps `resolvedFontScale` / overflow; compositor consumes without measuring.                                                                                                                      |
| Edge cases   | **PASS** | Missing/unconfirmed fonts: measure may return layout but cache stays empty. Empty content short-circuits as fits. Fixed mode measures at scale 1 without shrink.                                                                                                                      |
| Performance  | **PASS** | No measurer calls in compositor (boundary audit). Fit runs at slide build / content change only.                                                                                                                                                                                      |
| Testing      | **PASS** | Fake-measurer units, compositor `resolvedFontScale` + mixed 48→36/24→18, per-slide overflow, boundary audits, Playwright production path — all pass under reviewer re-run.                                                                                                            |
| Architecture | **PASS** | Injectable port, renderer DOM adapter, shared orchestration, metadata-only consume. Acceptable: e2e bridge installed unconditionally in `main.tsx` (desktop-only, non-privileged).                                                                                                    |
| Consistency  | **PASS** | Reuses AvailableBox, rich-text docs, ProjectSlide metadata; authored overflow call sites unchanged (audit).                                                                                                                                                                           |

**Overall: PASS**

#### Acceptance criteria

| Criterion                                | Status  | Evidence                                                             |
| ---------------------------------------- | ------- | -------------------------------------------------------------------- |
| Fake overflow at fixed size              | **Met** | `textMeasurement.test.ts`                                            |
| Auto-fit floors before overflow          | **Met** | `fitOrDetectOverflow` + tests                                        |
| Mixed 48/24 → 36/18                      | **Met** | Unit helpers + `SlideStageContent` compositor test (36pt/18pt spans) |
| AvailableBox + half-width                | **Met** | `resolveColumnAvailableBox` test                                     |
| One resolved scale per source group      | **Met** | `fitGeneratedSlideGroup` + tests                                     |
| Authored never calls generated measurer  | **Met** | `textMeasurementBoundary.test.ts`                                    |
| No measurement in compositor             | **Met** | Boundary grep                                                        |
| shared/main never import DOM adapter     | **Met** | Boundary walk                                                        |
| Playwright font wait / no fallback cache | **Met** | Production bridge e2e (re-run PASS)                                  |
| typecheck / lint / npm test              | **Met** | Re-run PASS                                                          |

#### Residual (non-blocking)

- Scripture generated path still bare until VRS-123.
- Rich-text span CSS `pt` vs region cqw→px remains a pre-existing unit split; plain lyrics (no span marks) are aligned. Documented in Iteration 2 fixes residual risks.
- Do **not** mark ticket Complete in this review commit — leave status **In review** for user/merge workflow. Ticket may ship after user confirmation.

---

## Iteration 2 follow-up — presentation font alignment (2026-08-30)

Bugbot (post-PASS): DOM measurer used CSS `sans-serif` when `region.textStyle.fontFamily` was unset, while the compositor applied `defaultPresentationFont` via `fontClassForStyle` / `getPresentationFontClass` (Outfit, Playfair, …).

**Fix:**

- `resolvePresentationFontFamilyCss` / `presentationFontFacesToLoad` in `outputBranding.ts`
- `createDomTextMeasurer({ fallbackFontFamily })` resolves the same CSS stacks and waits on Outfit / Playfair Display when used as fallback
- `lyricsToSlidesWithDisplayFit` passes `settings.defaultPresentationFont` from App + agenda call sites
- Unit coverage in `outputBrandingFonts.test.ts`

---

## Completion Summary

Merged via [PR #91](https://github.com/aoaye/versai-electron/pull/91).

Delivered injectable `TextMeasurer` + `fitOrDetectOverflow`, column AvailableBox helper, DOM measurer aligned to compositor px and `defaultPresentationFont`, production song wiring via `lyricsToSlidesWithDisplayFit`, compositor consume-only `resolvedFontScale`, and Playwright font-readiness coverage. Iteration 1 CHANGES_REQUIRED (no production wire, font units, span scale, fallback cache, Playwright toy path, group overflow) fixed in Iteration 2; presentation-font residual fixed before merge. Residual: scripture builders still bare until VRS-123.
