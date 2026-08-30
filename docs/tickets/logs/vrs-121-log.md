# VRS-121 — Paginate overflowing content into multiple slides

**Ticket:** VRS-121
**Epic:** 26 — Advanced Authoring & Display Design
**Status:** In review
**Updated:** 2026-08-30

---

## Design Review

**Verdict:** GO. Do not split. Dependencies VRS-093 / VRS-109 / VRS-120 are Complete (VRS-159 Complete and already stubs authority page counts). Scope is one concern — build-time pagination of overflowing **generated** content into a flat `ProjectSlide[]` with shared page metadata — and correctly defers preview carousel (VRS-122), remaining content-type wiring (VRS-123), and configurable split rules / song section markers (VRS-124).

### Blast radius

| Area                               | Paths / callers                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **New shared paginator**           | `paginateGeneratedContent` under `src/shared/textMeasurement/` (sibling to `fitOrDetectOverflow` / `fitGeneratedSlideContent`). Process-neutral; injectable `TextMeasurer` only.                                                                                                                                                                                                                                                                                                     |
| **ProjectSlide metadata**          | `src/shared/types.ts` — extend with generated-page fields (`pageIndex`, `pageCount`, `sourceSlideId`, template/variant revision, content hash, authoritative output id). Reuse existing `resolvedFontScale` / `fitSourceGroupId` / overflow evidence from VRS-120; clear or replace `fitOverflows` once pages fit.                                                                                                                                                                   |
| **Rich-text slice helper**         | `src/shared/slideDocuments/richText/` — add range extract/slice built on `deleteRange` / positions (`DocumentPosition`, `absoluteToPosition`). No second position model.                                                                                                                                                                                                                                                                                                             |
| **Segmentation**                   | `src/shared/textSegmenter.ts` (`segmentSentences` / `segmentWords` / grapheme) — break preference only; do not fork a second segmenter.                                                                                                                                                                                                                                                                                                                                              |
| **Fit priority / scale**           | Reuse `fitOrDetectOverflow` + `effectiveAutoFitFloor` so `preserve-font` / `balanced` / `minimize-pages` resolve **one** group scale before packing pages. Do not re-implement binary search in the paginator.                                                                                                                                                                                                                                                                       |
| **Authority geometry**             | `resolvePaginationAuthority` + `resolveAvailableBox` / `resolveAvailableBoxForTarget` (VRS-159). Paginate **once** against the authoritative output box. Feed resulting `authorityPageCount` into `resolveSharedPageCounts` where validation already stubs shared counts.                                                                                                                                                                                                            |
| **Lyrics path (wired today)**      | `lyricsToSlides` → `lyricsToSlidesWithFit` → `lyricsToSlidesWithDisplayFit` (`App.tsx`, `useAddToAgenda`). After fit, paginate any stanza that still `fitOverflows`.                                                                                                                                                                                                                                                                                                                 |
| **Scripture path (fit not wired)** | Sync `buildScriptureSlides` (`scriptureSlides.ts`) still emits one continuous slide (`lines 147–199`) or per-verse slides with **no** measurer. Add an async display-fit + paginate wrapper (mirror lyrics) for continuous (primary) and overflowing per-verse bodies; keep sync builder for callers that only need text. Call sites: `ScriptureLibraryBrowser`, `SongLibraryBrowser` scripture, `liveSuggestionStore`, `useAlignedScriptureSlides` / `buildAlignedScriptureSlides`. |
| **VRS-093 pipeline status**        | Complete: single `buildScriptureSlides` / `lyricsToSlides` / `parseSlideDeckContent`. No separate “pipeline package” — paginator exports from shared textMeasurement and is consumed by those builders’ async fit wrappers. Full multi-type unification remains VRS-123.                                                                                                                                                                                                             |
| **Navigation / go-live**           | `presentationStore` `nextSlide` / `prevSlide` / `goLive` walk flat `liveSlides` by id. `applyGeneratedSlidesLive` / `applyAgendaItemLive` already take `ProjectSlide[]`. Unique page ids → live advance works without nested groups. Carousel grouping is VRS-122 only.                                                                                                                                                                                                              |
| **Authored exclusion**             | Native decks / `TextOverflowMode` fixed\|shrink (`slideDocuments/types.ts`); `measureAuthoredOverflowFromGeometry` — never call `paginateGeneratedContent`. Negative test / call-site audit.                                                                                                                                                                                                                                                                                         |
| **Compositor**                     | Consume-only: apply `resolvedFontScale`; **no** measure or paginate on live render (existing VRS-120 boundary tests).                                                                                                                                                                                                                                                                                                                                                                |
| **Do not touch**                   | Preview carousel UI (VRS-122); quick text / captions / overlay unification (VRS-123); section-marker split rules (VRS-124); nested slide groups; per-output independent page graphs.                                                                                                                                                                                                                                                                                                 |

**Callers of interfaces being introduced/changed**

- `paginateGeneratedContent` — new; lyrics + scripture async wrappers; tests with `createFakeTextMeasurer`.
- `ProjectSlide` page metadata — VRS-122 carousel; validation/`resolveSharedPageCounts`; optional future invalidation checks.
- `fitGeneratedSlideContent` / `fitGeneratedSlideGroup` — remain fit-only; pagination is a separate step after overflow evidence exists (or a single orchestrator that calls fit then pack).
- `resolveSharedPageCounts` — consume real `authorityPageCount` from pagination when wiring validation; do not invent pages on Stage/Stream.

### Duplication check

| Existing                                     | Verdict                                                                                                                        |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `fitOrDetectOverflow` / `fitGeneratedSlide*` | **Reuse** for scale + overflow evidence; do not copy binary search into paginator.                                             |
| `lyricsToSlides` blank-line split            | Pre-pagination stanza boundaries; still run measurement pagination when a stanza overflows. Section-aware splits stay VRS-124. |
| `buildScriptureSlides` continuous concat     | **Input** to pagination, not a second pager. Prefer verse-marker / sentence breaks when packing.                               |
| `layoutPlan.sourceSlideId`                   | Unrelated (layout apply plan). Generated page field lives on `ProjectSlide` only — no collision.                               |
| Authored overflow / `estimateTextHeightPx`   | **Reject** for generated pagination.                                                                                           |
| Nested slide groups                          | **Rejected** by ticket — flat array + metadata.                                                                                |
| Render-time compositor pagination            | **Rejected** — hides pages from operator and violates live-path measurement ban.                                               |

No second measurer. One paginator in shared; renderer only supplies DOM measurer + template/box resolution (as lyrics already do).

### Interface proposal

```ts
// Conceptual — src/shared/textMeasurement/paginateGeneratedContent.ts

interface GeneratedPageFields {
  pageIndex: number // 0-based within the source group
  pageCount: number
  /** Logical cue id before pagination; VRS-122 groups on this. */
  sourceSlideId: string
  templateRevision: number
  variantKey?: string
  contentHash: string
  authoritativeOutputId: DisplayOutputId
  // resolvedFontScale + fitSourceGroupId already on ProjectSlide (VRS-120)
}

interface PaginateGeneratedContentInput {
  /** Pre-built generated slide (text / richText / scripture); not native authored. */
  slide: GeneratedFitSlideBase & { id: string; text?: string; scripture?: unknown }
  content: RichTextDocument
  region: DisplayTemplateRegion
  box: AvailableBox // authoritative output box only
  measurer: TextMeasurer
  sourceSlideId: string
  authoritativeOutputId: DisplayOutputId
  templateRevision: number
  variantKey?: string
  languageTag?: string | null
  /** Optional dual column boxes when measuring side-by-side scripture. */
  columnBoxes?: AvailableBox[]
}

async function paginateGeneratedContent(
  input: PaginateGeneratedContentInput
): Promise<ProjectSlide[]> // length 1 if fits; N pages otherwise
```

**Algorithm (intent):**

1. Run `fitOrDetectOverflow` on full content at authority box → `resolvedScale` + optional `overflowPosition`.
2. If fits → stamp scale + page metadata `pageIndex=0, pageCount=1`; return single slide.
3. If overflows → pack greedily at that scale: prefer break candidates (verse/section markers → paragraph → `segmentSentences` → clause heuristics → `segmentWords` → grapheme-safe), using measurer to find the longest prefix that fits; advance remainder until empty.
4. Stamp every page with the **same** `resolvedFontScale`, `sourceSlideId`, hashes, authority id, and `pageIndex`/`pageCount`; page slide ids `${sourceSlideId}:p${pageIndex}` (or equivalent unique suffix).
5. Non-authority outputs later auto-fit the same pages and may warn via `resolveSharedPageCounts` — they must not call this to invent extra pages.

**Helpers:** `extractDocumentRange` / slice at `DocumentPosition`; content hash over plain + structured marks + scripture blocks as applicable.

### Edge cases and failure modes

- Empty / whitespace → one empty page, fits, no split.
- Zero / clipped AvailableBox → do not infinite-loop; treat as overflow at start or return single slide with overflow flag (predictable, documented).
- Unbreakable run longer than box at min/preserve floor → grapheme-safe emergency split; last page may still `fitOverflows` only if even one grapheme cannot fit (degenerate box).
- `sizeMode: 'fixed'` → paginate at scale 1 (no shrink), matching VRS-120 fixed evidence.
- `preserve-font` vs `minimize-pages` vs `balanced` → scale from `effectiveAutoFitFloor` first; page count differs as AC fixtures document.
- Dual stacked scripture → measure combined height path used by compositor; split primary/secondary text in lockstep by verse markers when present.
- Dual side-by-side → pack against narrower/more constrained column (`resolveColumnAvailableBox`); same page ids/counts for all outputs.
- Lyrics multi-stanza → paginate **per overflowing stanza**; do not merge stanzas.
- Stale pages → content/template revision/variant/authority/font change regenerates; metadata hashes make mismatch detectable.
- Authored native slides → never enter paginator (assert).
- Live path → no measurer calls (existing boundary tests remain green).
- ID stability → continuous scripture base id remains `sourceSlideId`; pages get stable suffixes so go-live and autosave can address page 0.

### Test plan

**Unit (fake measurer):**

- Overflowing plain content → N slides with correct `pageIndex`/`pageCount` / shared scale / matching metadata.
- Sentence-boundary preference on fixture text (VRS-109 segmenter).
- `preserve-font` / `balanced` / `minimize-pages` fixtures → documented size vs page-count trade-off.
- Content/template/variant/authority hash change invalidates / differs from stale metadata.
- Authored-shaped input rejected or never invoked (negative).
- Shared page counts: authority N ⇒ `resolveSharedPageCounts` returns N for audience/stage/stream; non-authority `fitsAtMinimum: false` warns without extra pages.
- Document slice helper round-trips positions.

**Integration / characterization:**

- Long song lyrics through `lyricsToSlidesWithFit` (+ paginate) produces multiple pages when fake measurer forces overflow.
- Continuous scripture wrapper produces multiple pages from one selection.

**Boundary:**

- Compositor / live render still must not import paginate or measurer (extend VRS-120 grep tests).

**Gates:** `npm run typecheck`, `npm run lint`, `npm test`.

**Not required this ticket:** Playwright carousel (VRS-122); full quick-text/caption paths (VRS-123).

### Split assessment

**Do not split.** Algorithm + metadata + wire into the two existing generated builders (lyrics already fitted; scripture needs the async fit/paginate wrapper) is one reviewable concern. Pulling scripture wiring into VRS-123 would leave acceptance criteria for multi-page scripture unmet and stall VRS-122’s metadata consumer. Configurable rules and carousel remain correctly out of scope.

### Refined sequencing (also on ticket)

1. Page metadata on `ProjectSlide` + content-hash helper.
2. Rich-text range extract helper.
3. `paginateGeneratedContent` (fit → pack → stamp) + fake-measurer unit tests.
4. Lyrics: after `fitGeneratedSlideGroup`, paginate overflowing stanzas; keep `lyricsToSlidesWithDisplayFit` as the production entry.
5. Scripture: async `*WithDisplayFit`-style wrapper around `buildScriptureSlides` for continuous/overflowing verses; wire primary preview/add paths that already await async work where feasible.
6. Feed authority page counts into `resolveSharedPageCounts` at validation call sites that already stub them.
7. Verify go-live flat navigation with unique page ids; extend boundary grep; quality gates.

---

## Implementation notes

**Updated:** 2026-08-30

### What shipped

- Extended `ProjectSlide` with generated-page fields (`pageIndex`, `pageCount`, `sourceSlideId`, `templateRevision`, `variantKey`, `contentHash`, `authoritativeOutputId`); VRS-120 fit fields retained; `fitOverflows` cleared once pages fit.
- Added `extractDocumentRange` on the existing rich-text position model.
- Added `paginateGeneratedContent` in `src/shared/textMeasurement/`: reuses `fitOrDetectOverflow` (or an injected group `resolvedScale`), then greedy-packs with break preference verse → paragraph → sentence → clause → word → grapheme. Helpers: `hashGeneratedContent`, `isGeneratedPageStale`, `authorityPageCountFromSlides`.
- Lyrics: `lyricsToSlidesWithFit` fits the group then paginates each stanza; production entry remains `lyricsToSlidesWithDisplayFit`.
- Scripture: new `buildScriptureSlidesWithFit` / `buildScriptureSlidesWithDisplayFit`; sync `buildScriptureSlides` unchanged. Wired ScriptureLibraryBrowser, SongLibraryBrowser scripture add, and liveSuggestionStore accept paths. Falls back to sync slides when `document` is unavailable (Node tests).
- Validation / MultiOutputPreview consume `authorityPageCount` into `resolveSharedPageCounts`. Fixture editor still hardcodes `authorityPageCount={1}` (no paginated cue). When a paginated cue is available, `MultiOutputPreview` derives the count via `authorityPageCountFromSlides(cueSlides)`.
- Tests cover multi-page output, sentence breaks, fit-priority trade-offs, shared metadata, shared page counts, invalidation, authored exclusion audit, compositor boundary (`paginateGeneratedContent` banned in SlideStageContent), and flat id navigation.

### Issues

- `liveSuggestionStore` unit tests run without jsdom; DOM measurer threw until display-fit wrappers guard `typeof document === 'undefined'`.

---

## Implementation Review — Iteration 1

**Date:** 2026-08-30  
**Reviewer:** Independent agent (did not author the diff)  
**Overall verdict:** **CHANGES_REQUIRED**

### Quality gates (evidence)

| Gate                | Result               | Evidence                                                                                                                                                                                                                         |
| ------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck` | PASS (0 errors)      | exit 0; `typecheck:node` + `typecheck:web`                                                                                                                                                                                       |
| `npm run lint`      | PASS (0 warnings)    | exit 0                                                                                                                                                                                                                           |
| `npm test`          | PASS on clean re-run | First full run: 1 unrelated flake in `tests/unit/retrieval/vectorIndex.test.ts` (VRS-128 timeout / ENOTEMPTY). Focused VRS-121 suites: 14/14 pass. Flaky test alone: pass. Full suite re-run: **197 passed, 1 skipped, exit 0**. |

### Acceptance criteria verification

| AC                                                               | Verdict                    | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overflow → N slides with `pageIndex`/`pageCount` (fake measurer) | **Met (unit)**             | `paginateGeneratedContent.ts` pack loop ~478–552; test `overflowing content produces N slides with correct pageIndex/pageCount`                                                                                                                                                                                                                                                                                                                                                                                              |
| Sentence-boundary breaks when possible                           | **Met**                    | `chooseBreakOffset` tiers ~262–284 + `segmentSentences`; test `prefers sentence-boundary breaks on fixture text`                                                                                                                                                                                                                                                                                                                                                                                                             |
| preserve-font / balanced / minimize-pages trade-offs             | **Met**                    | Reuses `fitOrDetectOverflow` / floor; test `preserve-font, balanced, and minimize-pages trade scale vs page count`                                                                                                                                                                                                                                                                                                                                                                                                           |
| One resolved scale + matching metadata per source group          | **Met**                    | `stampPageMetadata` ~307–345; lyrics/scripture pass shared `resolvedScale`; test `stamps shared scale and matching metadata on every page`                                                                                                                                                                                                                                                                                                                                                                                   |
| Shared page ids/counts across outputs for one cue                | **Partial**                | Algorithm paginates once at authority (`authoritativeOutputId`); test `Audience/Stage/Stream share authority page ids and counts…` via `resolveSharedPageCounts`. **Gap:** `authorityPageCountFromSlides` is never called in production (only exported + tested). Fixture editor still hardcodes `authorityPageCount={1}` (`DisplayTemplateEditor.tsx` ~715–717). Log claim “live cues use authorityPageCountFromSlides” is **false**. For paths that do paginate, identical ids/counts hold by one shared `ProjectSlide[]`. |
| Invalidation via content/template/variant/authority/font hashes  | **Met (helper)**           | `hashGeneratedContent` / `isGeneratedPageStale` in `generatedPageHash.ts`; test `detects stale pages when content/template/variant/authority/font hash changes`. Font covered via `fontFamily` in content hash + optional `fontHash`. No production caller of `isGeneratedPageStale` yet — regeneration is rebuild-on-change.                                                                                                                                                                                                |
| Authored never paginated                                         | **Met (call-site)**        | Boundary test `paginateGeneratedContent is only imported from generated lyrics/scripture wrappers`; authored overflow callers forbid import. Unit test `never paginates authored-shaped native slides` is soft (does not invoke/reject). No runtime guard on `elements[]`.                                                                                                                                                                                                                                                   |
| Live navigation via flat unique page ids                         | **Met (characterization)** | Ids `${sourceSlideId}:p${pageIndex}` (`stampPageMetadata` ~325); `presentationStore.nextSlide` walks flat `liveSlides` by id (~106–125). Test `flat navigation works with unique page ids (presentationStore walk)` simulates that walk.                                                                                                                                                                                                                                                                                     |
| No paginate/measure in compositor                                | **Met**                    | `textMeasurementBoundary.test.ts`: `SlideStageContent` must not match `paginateGeneratedContent` / `measureTextBlock` / measurers; still matches `resolvedFontScale`.                                                                                                                                                                                                                                                                                                                                                        |
| typecheck / lint / test                                          | **Met**                    | See gates above (test after flake re-run).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

### End-to-end path audit (claim vs behaviour)

- **Lyrics:** `lyricsToSlidesWithDisplayFit` → fit → `paginateGeneratedContent` — wired in App / `useAddToAgenda`. OK.
- **Scripture (wired):** `buildScriptureSlidesWithDisplayFit` — `ScriptureLibraryBrowser`, SongLibraryBrowser scripture add, `liveSuggestionStore`. OK for those callers.
- **Scripture (primary workspace — FAIL):** App `activeLibraryTab === 'scriptures'` renders `ScriptureViewer` (`App.tsx` ~2291–2297), which builds slides via `useAlignedScriptureSlides` → sync `buildScriptureSlides` / `buildAlignedScriptureSlides` **without** display-fit or pagination (`ScriptureViewer.tsx` ~104–120, ~149–157). Those slides feed `onPreviewScripture` → go-live. Design review listed this call site; it was not wired. Overflowing continuous scripture therefore stays **one slide** on the main operator path.

### Seven dimensions

| Dimension    | Verdict              | Notes                                                                                                                                                                                                                                      |
| ------------ | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| UX           | **CHANGES_REQUIRED** | Main Scriptures tab preview/go-live does not expose multi-page pagination; operator cannot advance overflow pages for that path. Lyrics OK.                                                                                                |
| Correctness  | **CHANGES_REQUIRED** | Core paginator meets unit ACs; primary scripture E2E path does not deliver overflow→N pages. Log overclaims `authorityPageCountFromSlides` on live cues.                                                                                   |
| Edge cases   | **PASS**             | Empty content, zero box, grapheme progress, `document` undefined guard, maxPages loop guard covered by design/impl. Dual secondary uses length-ratio lockstep (not verse-marker sync) — acceptable for this ticket if documented.          |
| Performance  | **PASS**             | Build-time only; compositor/live banned from paginate/measure (boundary tests).                                                                                                                                                            |
| Testing      | **CHANGES_REQUIRED** | Strong fake-measurer coverage of algorithm + lyrics WithFit + boundary grep. Missing production test for `buildScriptureSlidesWithFit`; authored exclusion test does not exercise reject; no coverage that ScriptureViewer path paginates. |
| Architecture | **PASS**             | Shared `paginateGeneratedContent`, reuses VRS-120 fit, process-neutral measurer, flat `ProjectSlide[]`, thin display-fit wrappers. Helpers exported for invalidation/shared counts are unused in prod — fine once claims are honest.       |
| Consistency  | **CHANGES_REQUIRED** | Two scripture slide pipelines: LibraryBrowser/suggestion paginate; ScriptureViewer/aligned hook do not. Same product surface should not diverge.                                                                                           |

### Concrete fixes required

1. **Wire the primary scripture path:** Route `useAlignedScriptureSlides` / `ScriptureViewer` preview (and preferably `buildAlignedScriptureSlides`) through `buildScriptureSlidesWithDisplayFit` (or equivalent fit+paginate after alignment) with template/assignments/font context, so App Scriptures tab → preview → go-live produces the same page metadata as LibraryBrowser.
2. **Fix or fulfill the shared-counts claim:** Either call `authorityPageCountFromSlides` where live/validation cues feed `resolveSharedPageCounts`, or correct implementation notes so they do not claim live cues use that helper; keep fixture `authorityPageCount={1}` explicitly scoped to editor fixtures.
3. **Tests:** Add a unit test that `buildScriptureSlidesWithFit` (fake measurer) yields multi-page continuous scripture; add a regression that the ScriptureViewer/aligned build path (or its shared helper) invokes pagination when DOM/template context exists. Optionally harden authored exclusion with a runtime `elements` guard or a stronger static audit assertion.

### Unrelated noise

- One-time VRS-128 `vectorIndex` timeout under full coverage; not caused by this diff; passed on re-run.

---

## Implementation Review — Iteration 1 (recorded)

**Verdict retained:** **CHANGES_REQUIRED** (see above). Bugbot findings folded into Iteration 2 below.

---

## Iteration 2 — Fixes for Iteration 1 + Bugbot

**Date:** 2026-08-30  
**Status:** In review (fixes applied; awaiting re-review)

### What changed

1. **Primary scripture path wired**
   - `ScriptureViewer` passes `displayFit` (templates / assignments / font) into `useAlignedScriptureSlides`.
   - Hook routes primary-only through `buildScriptureSlidesWithDisplayFit`; dual path aligns then `fitScriptureSlidesWithDisplayFit`.
   - Extracted `fitAndPaginateScriptureSlides` / `fitScriptureSlidesWithDisplayFit` so aligned slides share the same fit+paginate entry as LibraryBrowser.

2. **`authorityPageCountFromSlides` production wiring**
   - `MultiOutputPreview` accepts optional `cueSlides` / `cueSourceSlideId` and derives authority page count via `authorityPageCountFromSlides` before `validateTemplateAgainstOutputs` → `resolveSharedPageCounts`.
   - Fixture editor still hardcodes `authorityPageCount={1}` with an honest comment (no paginated cue in the template fixture surface).
   - Corrected the earlier overclaim that “live cues use authorityPageCountFromSlides” unconditionally.

3. **Regression tests**
   - `tests/unit/utils/scriptureSlidesWithFit.test.ts`: continuous WithFit multi-page; secondary considered in group fit; `fitAndPaginateScriptureSlides` as the shared primary-path helper.
   - Extended `paginateGeneratedContent` tests: zero box, stacked dual combined height, side-by-side column boxes, verse-marker secondary lockstep.
   - `ScriptureViewer.browse.test.tsx` waits for fit metadata to settle before asserting no rebuild on browse-chapter-only changes.

4. **Bugbot — dual fit / secondary**
   - Group fit content concatenates primary+secondary for stacked arrangement (`scriptureFitContent`).
   - `prefixFits` stacked mode sums measured heights against the shared region box (not each against full box alone).
   - Side-by-side uses per-column boxes for primary/secondary measure.

5. **Bugbot — secondary verse lockstep**
   - `sliceSecondaryLockstep` prefers shared `[n]` verse markers; falls back to character-ratio only when markers are absent.

6. **Bugbot — zero / clipped box**
   - Early return: one overflow slide with `fitOverflows: true` (no grapheme shredding). Forced grapheme progress that still does not fit also stops as a single terminal overflow page.

7. **Bugbot — uncancelled async preview**
   - Generation guards in `ScriptureLibraryBrowser` (Enter preview + context actions) and `SongLibraryBrowser` scripture add; hook already cancelled async via `cancelled` + buildKey generation.

### Quality gates (this iteration)

| Gate                                     | Result            | Evidence                                          |
| ---------------------------------------- | ----------------- | ------------------------------------------------- |
| `npm run typecheck`                      | PASS (0 errors)   | `typecheck:node` + `typecheck:web` exit 0         |
| `npm run lint`                           | PASS (0 warnings) | `eslint --cache .` exit 0                         |
| Focused VRS-121 + ScriptureViewer browse | PASS              | paginate + scriptureSlidesWithFit + browse suites |
| `npm test`                               | PASS              | **198 passed, 1 skipped**, exit 0                 |

### Residual risks

- Interim sync slides may briefly preview before async fit settles on the Scriptures tab (same pattern as dual-alignment interim).
- Stacked dual height sum approximates compositor layout (no gap/`gap-sm`); very tight boxes may paginate one page earlier than on-screen.
- `cueSlides` is wired on `MultiOutputPreview` but the template editor fixture path still passes a bare `authorityPageCount={1}` — live multi-output warning surfaces must pass `cueSlides` when they exist.
- Authored exclusion remains call-site / boundary-test enforced (no runtime `elements[]` reject in the paginator).

---

## Implementation Review — Iteration 2

**Date:** 2026-08-30  
**Reviewer:** Independent agent (did not author the diff)  
**Commit under review:** `27f4a65` (+ working tree = clean aside from this log)  
**Overall verdict:** **PASS**

### Quality gates (evidence)

| Gate                   | Result            | Evidence                                                                                                                                    |
| ---------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`    | PASS (0 errors)   | exit 0; `typecheck:node` + `typecheck:web`                                                                                                  |
| `npm run lint`         | PASS (0 warnings) | `eslint --cache .` exit 0                                                                                                                   |
| Focused VRS-121 suites | PASS              | `paginateGeneratedContent`, `scriptureSlidesWithFit`, `textMeasurementBoundary`, `ScriptureViewer.browse` — **4 suites / 23 tests**, exit 0 |
| `npm test`             | PASS              | **198 suites passed, 1 skipped**; **1306 tests passed, 1 skipped**; exit 0                                                                  |

### Iteration 1 fixes — claim vs behaviour

| Required fix                                                               | Verdict | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wire primary ScriptureViewer / aligned path through display-fit + paginate | **Met** | `ScriptureViewer.tsx` builds `displayFit` from settings (~110–130) and always passes it into `useAlignedScriptureSlides`. Hook: primary-only → `buildScriptureSlidesWithDisplayFit` (~132–143); dual → `buildAlignedScriptureSlides` then `fitScriptureSlidesWithDisplayFit` (~117–130). Shared entry `fitAndPaginateScriptureSlides` (~67–118 in `scriptureSlidesWithDisplayFit.ts`). Browse regression waits for `pageCount` on settled slides (`ScriptureViewer.browse.test.tsx` ~79–86).                                |
| Fulfill or honest shared-counts claim                                      | **Met** | `MultiOutputPreview` derives count via `authorityPageCountFromSlides(cueSlides, …)` when `cueSlides` provided (~52–55). Fixture editor hardcodes `authorityPageCount={1}` with scoped comment (`DisplayTemplateEditor.tsx` ~715–718). Implementation notes no longer claim live cues always use the helper. **Residual (documented):** no current caller passes `cueSlides` yet — only the fixture uses MultiOutputPreview; shared ids/counts for a cue still hold because pagination produces one shared `ProjectSlide[]`. |
| Regression tests (WithFit + viewer path)                                   | **Met** | `tests/unit/utils/scriptureSlidesWithFit.test.ts`: continuous multi-page; secondary group fit; `fitAndPaginateScriptureSlides` shared-entry regression. Extended paginate tests: zero box, stacked combined height, side-by-side columns, verse-marker lockstep.                                                                                                                                                                                                                                                            |

### Bugbot follow-ups (Iteration 2)

| Claim                             | Verdict | Evidence                                                                                                                                                                       |
| --------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Dual-fit secondary in group scale | **Met** | `scriptureFitContent` concatenates primary+secondary for stacked (~55–61); `prefixFits` stacked sums measured heights (~258–264); side-by-side uses column boxes (~248–256).   |
| Verse-marker secondary lockstep   | **Met** | `sliceSecondaryLockstep` / `secondaryRangeForPrimarySlice` prefer `[n]` markers (~368–442); test `slices secondary by shared [n] verse markers`.                               |
| Zero / clipped box                | **Met** | Early `stampSingle(false, …)` when `boxPx` ≤ 0 (~597–604); forced grapheme that still overflows stops as one terminal page (~737–752); unit test covers zero box.              |
| Async generation guards           | **Met** | `ScriptureLibraryBrowser` `previewGenerationRef` (~114–145, ~238+); `SongLibraryBrowser` `scriptureAddGenerationRef`; hook `cancelled` + `generation === buildKey` (~112–153). |

### Acceptance criteria verification

| AC                                                       | Verdict             | Evidence                                                                                                                                                                          |
| -------------------------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overflow → N slides with `pageIndex`/`pageCount`         | **Met**             | Pack loop + stamp; tests in `paginateGeneratedContent.test.ts` and `scriptureSlidesWithFit.test.ts`                                                                               |
| Sentence-boundary breaks when possible                   | **Met**             | `chooseBreakOffset` tiers + fixture test                                                                                                                                          |
| preserve-font / balanced / minimize-pages trade-offs     | **Met**             | Reuses `fitOrDetectOverflow` floors; trade-off test                                                                                                                               |
| One resolved scale + matching metadata per source group  | **Met**             | `stampPageMetadata`; shared `resolvedScale` from group fit; stamp test                                                                                                            |
| Audience/Stage/Stream identical page ids/counts          | **Met**             | Single authority pagination → shared `ProjectSlide[]`; `resolveSharedPageCounts` + `authorityPageCountFromSlides` unit test; MultiOutputPreview derives when `cueSlides` supplied |
| Invalidation via content/template/variant/authority/font | **Met (helper)**    | `hashGeneratedContent` / `isGeneratedPageStale`; rebuild-on-change in callers                                                                                                     |
| Authored never paginated                                 | **Met (call-site)** | Boundary grep restricts `paginateGeneratedContent` imports to lyrics/scripture wrappers                                                                                           |
| Live navigation via flat unique page ids                 | **Met**             | `${sourceSlideId}:p${pageIndex}`; `presentationStore.nextSlide` flat walk; characterization test                                                                                  |
| typecheck / lint / test                                  | **Met**             | Gates above                                                                                                                                                                       |

### End-to-end path audit

- **Lyrics:** `lyricsToSlidesWithDisplayFit` → fit → paginate — App / `useAddToAgenda`. OK.
- **Scripture LibraryBrowser / SongLibraryBrowser / liveSuggestionStore:** `buildScriptureSlidesWithDisplayFit`. OK + generation guards.
- **ScriptureViewer (primary workspace):** display-fit wired through hook — Iteration 1 gap **closed**.
- **Compositor:** still banned from paginate/measure (boundary tests green).
- **MultiOutputPreview:** production-ready `cueSlides` API; fixture still `authorityPageCount={1}` (honest residual).

### Seven dimensions

| Dimension    | Verdict  | Notes                                                                                                                                                                                                                       |
| ------------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX           | **PASS** | Scriptures tab preview/go-live now receives paginated pages after fit settles; lyrics unchanged. Brief interim sync slides match existing dual-align pattern (documented residual).                                         |
| Correctness  | **PASS** | Core ACs met; Iteration 1 primary-path and shared-counts honesty gaps closed; bugbot dual/zero-box/lockstep/async fixes verified in code + tests.                                                                           |
| Edge cases   | **PASS** | Empty content, zero box, grapheme terminal overflow, `document` undefined guard, maxPages loop, stacked/side-by-side measure, verse lockstep covered.                                                                       |
| Performance  | **PASS** | Build-time only; compositor/live measurement ban intact.                                                                                                                                                                    |
| Testing      | **PASS** | Algorithm + lyrics + scripture WithFit + dual/lockstep/zero-box + ScriptureViewer settle + boundary grep. Authored exclusion remains call-site audit (acceptable residual).                                                 |
| Architecture | **PASS** | Shared `paginateGeneratedContent`; thin display-fit wrappers; `fitAndPaginateScriptureSlides` shared by LibraryBrowser and aligned hook; flat `ProjectSlide[]`.                                                             |
| Consistency  | **PASS** | Scripture pipelines converge on the same fit+paginate helpers. Minor residual: DisplayTemplateEditor comment implies live surfaces already pass `cueSlides`; none do yet — residual risk section is the accurate statement. |

### Residual (non-blocking)

- Brief empty preview while `isAligning` (sync interim no longer exposed when `displayFit` is set).
- Stacked dual height sum omits compositor gap.
- `cueSlides` not yet fed from a live cue surface into MultiOutputPreview (API ready).
- No runtime `elements[]` reject inside the paginator.

### Unrelated noise

- None this run (full suite clean; prior Iteration 1 vectorIndex flake not reproduced).

---

## Post-PASS Bugbot residuals (2026-08-30)

Fixed before merge:

1. **Side-by-side group scale** — `scriptureGroupFitContents` measures primary and secondary separately against the column box (no longer primary-only).
2. **Add Flow / preview interim** — with `displayFit`, hook returns empty while aligning; ScriptureViewer skips preview push and disables Add to Flow until fit settles.
3. **Verse-click ids** — `resolvePaginatedSlideId` maps continuous/per-verse base ids to `${base}:p0` after pagination.

---

## Completion Summary

Merged via [PR #92](https://github.com/aoaye/versai-electron/pull/92).

Delivered build-time `paginateGeneratedContent` into flat `ProjectSlide[]` with shared page metadata; lyrics and scripture (including ScriptureViewer) wired through display-fit + pagination; dual-fit / verse lockstep / zero-box / async guards; post-PASS fixes for side-by-side secondary scale, interim Add Flow blocking, and paginated verse-click ids. Residual: stacked dual gap approximation; MultiOutputPreview `cueSlides` API ready but not all live surfaces feed it yet.
