# VRS-121 — Paginate overflowing content into multiple slides

**Ticket:** VRS-121
**Epic:** 26 — Advanced Authoring & Display Design
**Status:** In progress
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
- Validation / MultiOutputPreview continue to consume `authorityPageCount` into `resolveSharedPageCounts` (fixture editor still passes 1; live cues use `authorityPageCountFromSlides`).
- Tests cover multi-page output, sentence breaks, fit-priority trade-offs, shared metadata, shared page counts, invalidation, authored exclusion audit, compositor boundary (`paginateGeneratedContent` banned in SlideStageContent), and flat id navigation.

### Issues

- `liveSuggestionStore` unit tests run without jsdom; DOM measurer threw until display-fit wrappers guard `typeof document === 'undefined'`.
