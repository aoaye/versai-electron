# VRS-120 — Add measured auto-fit and overflow detection

**Ticket:** VRS-120
**Epic:** 26 — Advanced Authoring & Display Design
**Status:** In progress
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

Status remains **In progress** pending implementation review.
