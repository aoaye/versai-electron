# VRS-122 — Add carousel navigation for paginated slides in preview

**Ticket:** VRS-122
**Epic:** 26 — Advanced Authoring & Display Design
**Status:** In progress
**Updated:** 2026-08-30

---

## Design Review

**Verdict:** GO. Do not split. Dependencies VRS-121 (Complete) and VRS-102 (Complete) are in place: `ProjectSlide` carries `pageIndex` / `pageCount` / `sourceSlideId`, and `useKeyboardScope` / `KeyboardScopeProvider` already gate chords before live arrows in `useGlobalKeyboardShortcuts`. Scope is one concern — preview page chrome + focus-scoped page navigation without agenda pollution or rebinding global live arrows (VRS-088).

### Blast radius

| Area                        | Paths / callers                                                                                                                                                                                                                                                                          |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **New UI**                  | `SlidePageCarousel` under `src/renderer/src/components/workspace/` (or `preview/`). Mount in the **center preview pane** (`SlideEditor` chrome when the active slide is multi-page). Do not bury it only in `OutputPreview` (program/live column) or `MediaPreview` (media transport).   |
| **Page-group helper**       | Pure `resolveSlidePageGroup(slides, activeSlideId)` — filter by `sourceSlideId`, sort by `pageIndex`, expose 0-based index + count. Prefer `src/shared/` next to `generatedPageHash.ts` / `authorityPageCountFromSlides` so tests stay process-neutral; renderer only renders.           |
| **Keyboard scope registry** | `KEYBOARD_SCOPE_IDS` in `src/renderer/src/keyboard/scope.ts` — add `'slide-page-carousel'`. Register via `useKeyboardScope`; handlers consume `ArrowLeft` / `ArrowRight` / `Escape`.                                                                                                     |
| **Global dispatch**         | `useGlobalKeyboardShortcuts` / `handleGlobalKeyDown` — scoped dispatch already runs before live `nextSlide`/`prevSlide` and before Shift+preview chords. Carousel handlers must return `true` so live `liveSlideId` is unchanged. No new App.tsx document listener.                      |
| **Preview navigation**      | `presentationStore.setActiveSlideId` / `nextPreviewSlide` / `prevPreviewSlide`. Carousel uses **setActiveSlideId** within the source group only — not full-deck `nextPreviewSlide` (that crosses stanza/cue boundaries).                                                                 |
| **Agenda selection**        | `serviceFlowStore.activeId` + `slidesByItemId[itemId]`. Page advance must **not** call `setActiveId` / `commitAgendaPlan` / builders. One `ProjectItem` already owns N page slides (VRS-121 ids `${sourceSlideId}:p${pageIndex}`).                                                       |
| **Builders (read-only)**    | `addToAgendaBuilders` / `buildScriptureAgendaItem` / `lyricsToSlides*` — verify one agenda row; do not invent per-page items.                                                                                                                                                            |
| **Focus chrome**            | Match existing focus rings (`ring-1` / `ring-2` + `ring-action-primary`, `focus-visible:ring-*` on ScriptureViewer / MediaBrowser). Escape **blurs** the carousel root so the next unscoped arrow returns to live (VRS-088). Prefer explicit blur over media-grid’s consume-only Escape. |
| **Do not touch**            | Pagination algorithm (VRS-121); live page transitions beyond flat slide advance; rebinding default arrows to preview; one Agenda row per page; VRS-088 preview-leads mode; VRS-160 epic verification.                                                                                    |

**Callers of interfaces being introduced/changed**

- `SlidePageCarousel` — new; mounted from `SlideEditor` (and/or a thin wrapper used wherever center preview hosts paginated decks).
- `resolveSlidePageGroup` — carousel + unit tests; optional reuse by future page chips.
- `KeyboardScopeId` union — every `isKeyboardScopeId` / scope test fixture must know the new id.
- `setActiveSlideId` — existing; carousel is a new caller constrained to group peers.

### Duplication check

| Existing                                            | Verdict                                                                                                                                                                                                   |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SlideEditor` thumbnail grid                        | Already lists every page as a clickable slide. **Keep**; carousel adds **page indicator + scoped arrow** UX, not a second grid. Optional: badge `p/N` on thumbnails is out of scope unless needed for AC. |
| `presentationStore.nextPreviewSlide` / Shift+arrows | Full preview-deck walk. **Do not** reuse for in-group page steps when carousel focused.                                                                                                                   |
| `authorityPageCountFromSlides`                      | Count helper only. Carousel needs ordered peer slides + current index — new small resolver, may call it for `pageCount` fallback.                                                                         |
| `layoutPlan.sourceSlideId`                          | Unrelated layout-apply field. Group only on `ProjectSlide.sourceSlideId`.                                                                                                                                 |
| Media-grid / verse-grid / suggestion-strip scopes   | **Pattern reuse** (`useKeyboardScope` + handler return true). New scope id; do not overload `media-grid`.                                                                                                 |
| Nested slide groups                                 | **Rejected** (VRS-121) — flat array + metadata.                                                                                                                                                           |
| Global arrow → preview by default                   | **Rejected** — contradicts VRS-088.                                                                                                                                                                       |

### Interface proposal

```ts
// Conceptual — shared helper + renderer carousel

/** null when active slide lacks a multi-page source group (pageCount <= 1 or missing metadata). */
function resolveSlidePageGroup(
  slides: readonly ProjectSlide[],
  activeSlideId: string
): {
  sourceSlideId: string
  pages: ProjectSlide[] // sorted by pageIndex
  pageIndex: number // 0-based; matches active page
  pageCount: number
} | null

// KeyboardScopeId += 'slide-page-carousel'

interface SlidePageCarouselProps {
  slides: ProjectSlide[]
  activeSlideId: string
  /** Updates preview cue only; must not change serviceFlowStore.activeId. */
  onSelectPage: (slideId: string) => void
}

// Handlers (consume → preventDefault via global dispatcher):
// ArrowLeft  → previous page in group (clamp at 0)
// ArrowRight → next page in group (clamp at pageCount-1)
// Escape     → blur carousel root; return true (do not clear live output)
```

**Display:** `pageIndex + 1 of pageCount` (operator-facing 1-based). Show prev/next controls; root is `tabIndex={0}` with `data-kbd-scope="slide-page-carousel"` and a visible focus ring when focused.

**Visibility:** Render only when `resolveSlidePageGroup` is non-null (`pageCount > 1`). Single-page stamped slides (`pageCount === 1`) hide the chrome.

### Edge cases and failure modes

- Active slide with no `sourceSlideId` / no `pageCount` → hide carousel; global arrows unchanged.
- `pageCount === 1` → hide (metadata present but not paginated for the operator).
- Missing peer pages (corrupt/partial save) → use slides present for that `sourceSlideId`; prefer stamped `pageCount` when peers incomplete; clamp navigation; do not throw.
- Unsorted / duplicate `pageIndex` → sort stably by `pageIndex` then `id`.
- Multiple source groups in one agenda item (song stanzas) → navigate **only** within the active slide’s `sourceSlideId`; at group edges, clamp (do not jump to next stanza via carousel).
- Transient library preview vs agenda `slidesByItemId` → both flow through `selectPreviewSlides`; carousel consumes that array.
- Carousel focused + Space / go-live → allow global go-live (handler returns false for unhandled chords) so take model stays intact.
- Carousel focused + Escape → blur only; second Escape (unscoped) may clear output per existing binding.
- Live on page 0, preview advances pages via carousel → `liveSlideId` unchanged (asserted).
- Agenda row count → selecting pages never inserts items; five-page passage remains one `ProjectItem` with five slide ids.
- Save/reopen → indicator reads persisted VRS-121 fields; no carousel-owned persistence.
- Focus steal → do not auto-focus carousel on selection change; operator clicks/Tabs into it (or explicit focus control). Avoid interrupting live arrow muscle memory.
- Authored native decks without page metadata → no carousel (VRS-121 authored exclusion).

### Test plan

**Unit (pure helper):**

- Multi-page fixture → correct group, sorted order, `2 of 4` indices.
- Single-page / missing metadata → `null`.
- Clamp at first/last page.
- Partial peers + stamped `pageCount`.

**Component / keyboard (mirror `mediaGridScope.test.tsx`):**

- Focus carousel → ArrowRight changes `activeSlideId` within group; `liveSlideId` unchanged.
- Blur / unfocused document → ArrowRight still calls live `nextSlide`.
- Escape blurs; subsequent ArrowRight moves live.
- Agenda: `serviceFlowStore.activeId` and `items.length` unchanged while paging; five internal ids remain under one item.

**Characterization (light):**

- Fixture with persisted `pageIndex`/`pageCount`/`sourceSlideId` after “reopen” (store hydrate) still drives the indicator.

**Gates:** `npm run typecheck`, `npm run lint`, `npm test`.

**Not required this ticket:** Playwright epic suite (VRS-160); live cross-fade between pages; thumbnail p/N badges unless needed for indicator AC.

### Split assessment

**Do not split.** Indicator + scoped keys + agenda-stability assertions are one preview interaction surface. Pulling keyboard into a separate ticket would leave the carousel unable to meet AC without inventing a second key path. Pagination and live-only polish stay correctly out of scope.

### Refined sequencing (also on ticket)

1. Add `resolveSlidePageGroup` (+ unit tests) and `'slide-page-carousel'` to `KEYBOARD_SCOPE_IDS`.
2. Implement `SlidePageCarousel` (indicator, prev/next, focus ring, scope handlers with Escape blur).
3. Mount in `SlideEditor` preview chrome when the active slide is multi-page; wire `onSelectPage` → `setActiveSlideId`.
4. Assert live/`activeId` stability in keyboard harness tests; confirm one agenda row / N page ids for a five-page fixture.
5. Quality gates.

---

## Implementation notes

**Updated:** 2026-08-30

### What shipped

- Shared pure helper `resolveSlidePageGroup(slides, activeSlideId)` in
  `src/shared/textMeasurement/resolveSlidePageGroup.ts` (exported from
  `textMeasurement/index.ts`). Returns `{ sourceSlideId, pages, pageIndex, pageCount }`
  or `null` when metadata is missing / `pageCount <= 1`. Peers sorted by `pageIndex`
  then `id`; stamped `pageCount` preferred when peers are incomplete.
- Registered `'slide-page-carousel'` in `KEYBOARD_SCOPE_IDS`.
- New `SlidePageCarousel` (`src/renderer/src/components/workspace/SlidePageCarousel.tsx`):
  1-based `N of M` indicator, prev/next buttons, `tabIndex={0}`,
  `data-kbd-scope="slide-page-carousel"`, focus-visible ring. Scoped
  `ArrowLeft`/`ArrowRight` clamp within the source group via `onSelectPage`;
  `Escape` blurs the focused element and returns `true`. Hidden when the helper
  returns null.
- Mounted in `SlideEditor` header chrome beside the slide count;
  `onSelectPage={onSelectSlide}` → preview `setActiveSlideId` only (no agenda
  `setActiveId` / builders).

### Tests

- `tests/unit/shared/resolveSlidePageGroup.test.ts` — missing metadata, pageCount 1,
  unsorted peers, partial peers + stamped count, clamp edges.
- `tests/unit/keyboard/slidePageCarouselScope.test.tsx` — focused arrows change
  preview only (`liveSlideId` stable); unfocused arrows still move live; Escape
  blurs then live arrows resume; five-page fixture keeps one agenda row + five
  page ids; indicator reads persisted VRS-121 metadata after hydrate.

### Quality gates

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 200 passed, 1 skipped (1319 tests)

### Divergences / residuals

- No auto-focus on selection change (per ticket).
- Pagination / live transitions / VRS-088 default rebinding / per-page agenda rows
  untouched.
- Thumbnail `p/N` badges not added (out of scope unless needed for AC; indicator
  chrome covers the AC).
- Epic Playwright suite remains VRS-160.
