# VRS-123 — Apply templates and pagination to generated text content

**Ticket:** VRS-123
**Epic:** 26 — Advanced Authoring & Display Design
**Status:** In progress
**Updated:** 2026-08-31

---

## Design Review

**Verdict:** GO. Do not split. Dependencies VRS-118 / VRS-121 are Complete (VRS-122 also Complete on this branch). Scope is one concern — make every **assignment-matrix content type** resolve and paginate for **generated** text end-to-end, while authored decks stay exempt. Do not invent a song-specific compositor (VRS-097) or a new `caption` `DisplayContentType`.

### Background staleness (ticket vs code today)

| Ticket claim                                                                                                     | Current code                                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Only scripture uses configurable layout; non-scripture falls through to `text-only` at SlideStageContent 164–175 | **Stale.** Compositor already renders non-element slides through template regions (`SlideStageContent.tsx` ~351–385). Legacy `renderLegacyLayout` remains only for authored `image-only` / split layouts. |
| `lyricsToSlides` produces slides with no template assignment                                                     | **Partially stale.** Production paths use `lyricsToSlidesWithDisplayFit` (fit + VRS-121 pagination), but hardcode `contentType: 'presentation'` instead of `'song'`.                                      |
| Scripture needs VRS-121 pagination wiring                                                                        | **Done in VRS-121** via `scriptureSlidesWithDisplayFit` / `useAlignedScriptureSlides`.                                                                                                                    |
| Assignment matrix has no non-scripture consumers                                                                 | **Mostly true for resolve.** `contentTypeForSlide` still maps everything non-scripture → `presentation`. Payload builders never pass live `ProjectItem.type`. MediaPreview / OutputPreview likewise.      |

### Blast radius

| Area                        | Paths / callers                                                                                                                                                                                                                                                                                                                                          |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Content-type resolution** | `src/shared/displayTemplates/resolve.ts` — `contentTypeForSlide` / `resolveDisplayTemplate`. Today: scripture vs presentation only.                                                                                                                                                                                                                      |
| **Payload builders**        | `outputPayloads.ts` `resolvedTemplate` / `resolveOutputDisplayTemplate`; `useOutputPayloadSync` builds `OutputSnapshot` without item type. Must thread live agenda item type.                                                                                                                                                                            |
| **Preview mirrors**         | `OutputPreview.tsx` `resolveDisplayTemplate` (preview + live); `MediaPreview.tsx` hardcodes `presentation` (or scripture flag).                                                                                                                                                                                                                          |
| **Song generation**         | `lyricsSlidesWithDisplayFit.ts` → `lyricsToSlidesWithFit` → `paginateGeneratedContent`. Callers: `App.tsx`, `useAddToAgenda.ts`. Fix content type to `song`; keep blank-line stanza split (VRS-124 owns section markers).                                                                                                                                |
| **Scripture generation**    | Already `contentType: 'scripture'`. Verify payload path uses item/slide type consistently; no second pager.                                                                                                                                                                                                                                              |
| **Quick / custom text**     | Product meaning: generated plain-text cues of type `other` (and blank/`presetTemplates` presentation text that is **not** a native deck). `buildBlankAgendaItem`, `presetTemplates.ts`, imported plain text via `parseImportedDocumentToSlides` when not native. Need display-fit + paginate at build/add time, mirroring lyrics.                        |
| **Captions**                | **Region role**, not a matrix row. Fixture `caption` in `TemplatePreviewFixtures` uses `roleContent.caption`. Default stream assignments already point song/presentation/media/other at `lowerThird`. Wire: resolve correct content-type template; fill `roleContent` when producers have caption/title text; compositor already paints caption regions. |
| **Media overlays**          | `MediaPreview` + live background + `SlideStageContent`. Resolve with active item’s content type when overlay text comes from a song/scripture/other cue; use `media` when the live/active item is `media` and overlay text is present. Never invent text from filename (existing App.tsx rule).                                                          |
| **Authored exclusion**      | `parseSlideDeckContent` → `projectNativeDeckForPresentation` (elements / authored geometry). Legacy layout modes. VRS-156 shrink/fixed. **Never** call `paginateGeneratedContent`. Extend negative / allowlist tests (`textMeasurementBoundary.test.ts`).                                                                                                |
| **Assignment UI**           | `AssignmentMatrix.tsx` / `useDisplayTemplates` — already edit song/scripture/presentation/media/other. **Consumers only** this ticket; no matrix UI redesign.                                                                                                                                                                                            |
| **Do not touch**            | Section-aware `[Verse]`/`[Chorus]` (VRS-124); dual-translation layouts (Epic 25); authored overflow warnings (VRS-156); carousel (VRS-122); epic e2e suite (VRS-160).                                                                                                                                                                                    |

**Callers of interfaces being introduced/changed**

- `OutputSnapshot.liveContentType` (or equivalent) — `useOutputPayloadSync`, tests in `outputPayloads.test.ts`.
- `resolveDisplayTemplate({ contentType })` — payloads, OutputPreview, MediaPreview, lyrics/scripture/plain-text display-fit wrappers.
- Optional shared `fitAndPaginatePlainTextSlides` / `GeneratedDisplayFitContext` — lyrics + other/presentation generated builders; update paginate import allowlist if extracted to a new file.
- `contentTypeForSlide` — keep scripture detection; prefer explicit `contentType` / item type over slide heuristics for song/media/other.

### Duplication check

| Existing                                                         | Verdict                                                                                                                                                                          |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lyricsToSlidesWithDisplayFit` / `scriptureSlidesWithDisplayFit` | **Reuse pattern.** Prefer a thin shared “resolve authority template + body box + DOM measurer + fit + paginate” helper for plain-text generated slides rather than a third copy. |
| `SlideStageContent` template region path                         | **Reuse.** Songs/other use the same compositor once the payload template is correct.                                                                                             |
| Separate song renderer                                           | **Rejected** (ticket + VRS-097).                                                                                                                                                 |
| New `DisplayContentType` `'caption'`                             | **Rejected.** Caption is a region role; matrix already has five item types.                                                                                                      |
| Authored `measureAuthoredOverflowFromGeometry`                   | **Do not** use for generated pagination.                                                                                                                                         |
| `buildSongAgendaItem` bare `lyricsToSlides`                      | Sync builder may stay for text-only callers; production add/preview must keep `lyricsToSlidesWithDisplayFit` (already true in `useAddToAgenda` / App).                           |

### Interface proposal

```ts
// OutputSnapshot — thread live agenda item type into payload resolve
interface OutputSnapshot {
  // ...existing fields
  /** From live ProjectItem.type when live; drives assignment matrix row. */
  liveContentType?: DisplayContentType
}

// Prefer explicit type over slide inference for non-scripture
function resolveDisplayTemplate(args: {
  templates?: DisplayTemplate[]
  assignments?: DisplayTemplateAssignments
  outputId: DisplayOutputId
  slide?: ProjectSlide | null
  contentType?: DisplayContentType // from item type or caller
}): DisplayTemplate

// Shared generated plain-text fit (conceptual; may live next to lyricsSlidesWithDisplayFit)
interface GeneratedDisplayFitContext {
  templates?: DisplayTemplate[]
  assignments?: DisplayTemplateAssignments
  defaultPresentationFont?: string
  contentType: DisplayContentType // 'song' | 'presentation' | 'other' | 'media'
}

async function fitAndPaginateGeneratedPlainTextSlides(
  slides: ProjectSlide[],
  context: GeneratedDisplayFitContext
): Promise<ProjectSlide[]>
```

**Mapping for ticket language → matrix rows**

| Ticket phrase       | `DisplayContentType`                                                                                                             | Generation path                                      |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Songs               | `song`                                                                                                                           | `lyricsToSlidesWithDisplayFit`                       |
| Scripture           | `scripture`                                                                                                                      | existing scripture display-fit (verify payload type) |
| Quick / custom text | `other` (blank/preset cues); `presentation` when item type is presentation but slides are plain generated text, not native decks | shared plain-text fit helper at add/build            |
| Captions            | N/A (region); layout via assigned template (often lower-third on stream)                                                         | `roleContent.caption` when available                 |
| Media overlays      | `media` when item is media; else the cue’s type                                                                                  | MediaPreview + payload resolve                       |

**Authored decks:** if `slide.elements?.length` or native deck document / legacy non-`text-only` layout (except lower-third routed through template without pagination) → skip generated fit/paginate.

### Edge cases and failure modes

- Missing live item / empty `liveContentType` → keep today’s fallback (`contentTypeForSlide` → presentation) so outputs never crash.
- Scripture slide always resolves as `scripture` even if item type is wrong (structured `slide.scripture` / `isScriptureSlide`).
- Authored lower-third `slide.layout === 'lower-third'` keeps existing resolve special-case (non-scripture → lower-third builtin), independent of matrix (VRS-118).
- Template/assignment change after slides built → pages may be stale until cue regenerates; document regenerate-on-settings-change only if a cheap hook already exists; otherwise note for VRS-160, do not block.
- No `document` (non-DOM) → bare slides without fit (existing lyrics behaviour).
- Media item with empty slides and no overlay text → no text compositor work.
- Long `other` / presentation plain text without blank-line breaks → single-slide pagination still splits via VRS-121 segmenter.
- Do not paginate imported/native decks that happen to have only a text element — treat as authored (elements path).

### Test plan

| Layer                        | Coverage                                                                                                                                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Unit — resolve**           | Assignment defaults/overrides for `song`, `presentation`, `media`, `other` reach `resolveDisplayTemplate` / `buildAudiencePayload` / stage / stream when `liveContentType` is set. Scripture unchanged. |
| **Unit — lyrics**            | `lyricsToSlidesWithDisplayFit` resolves the **song** row (not presentation); long lyric stanza still paginates under song template body box.                                                            |
| **Unit — plain generated**   | `other` / presentation plain-text helper paginates when region overflows; stamps page metadata.                                                                                                         |
| **Unit — authored negative** | `parseSlideDeckContent` / element slides / legacy layouts never import or call `paginateGeneratedContent`; extend allowlist test if a new wrapper file is added.                                        |
| **Component**                | MediaPreview / OutputPreview pass content type so assigned template id appears on `data-display-template` (or equivalent). Caption region visible when `roleContent.caption` + visible caption region.  |
| **Quality gates**            | `npm run typecheck`, `npm run lint`, `npm test`.                                                                                                                                                        |

### Split assessment

**Do not split.** One concern: assignment-matrix consumers for generated text. Caption-as-content-type would be a mistaken split. Deferring `other`/media to another ticket would leave the matrix half-dead (the VRS-118/121 deferral this ticket exists to close). VRS-124 remains correctly out of scope for section split rules.

---

## Implementation notes

**Updated:** 2026-08-31

### What shipped

1. **`OutputSnapshot.liveContentType`** — threaded from live `ProjectItem.type` in `useOutputPayloadSync` into `resolvedTemplate` / `resolveOutputDisplayTemplate`.
2. **`resolveDisplayTemplate`** — scripture slides always win; non-scripture prefers explicit `contentType` over `contentTypeForSlide` presentation fallback.
3. **`OutputPreview` / `MediaPreview`** — pass active/live item type (media → `'media'`) into resolve; `data-display-template` reflects the matrix row.
4. **`lyricsToSlidesWithDisplayFit`** — resolves **`song`** row; stamps `roleContent` when title/section/caption provided; production callers unchanged on display-fit path.
5. **Shared helper** — `generatedPlainTextSlidesWithDisplayFit.ts` (`GeneratedDisplayFitContext`, `fitGeneratedPlainTextSlidesWithDisplayFit`, `fitAndPaginateGeneratedPlainTextSlides`, authored exemption, `withGeneratedRoleContent`). Wired at blank add, plain-text import, and preset expand.
6. **Captions** — blank/other/presentation/preset slides stamp `roleContent.title` / `caption` / `body` when producers have text; media never invents filename overlays.
7. **Authored exclusion** — element / legacy non-`text-only` slides skip pagination; allowlist + negative boundary tests extended.

### Tests / gates

- Unit: assignment rows for song/presentation/media/other on audience/stage/stream; scripture override; lyrics song row; plain-text pagination; authored negative; MediaPreview template id; sync threads live type.
- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 202 suites passed (1 skipped), 1334 tests passed

### Residuals / follow-ups

- Template/assignment changes after slides were built may leave pages stale until cue regenerates (noted in design review; VRS-160).
- Section-aware `[Verse]`/`[Chorus]` still VRS-124.
- Ticket left **In progress** (no Complete / no PR per instruction).
