# VRS-124 — Add configurable split rules

**Ticket:** VRS-124
**Epic:** 26 — Advanced Authoring & Display Design
**Status:** In progress
**Updated:** 2026-08-31

---

## Design Review

**Verdict:** GO. Do not split. Dependencies VRS-118 / VRS-121 / VRS-123 are Complete.
Scope is one concern — honour template `splitRules` as an upper bound before VRS-120/121
measurement pagination, with section-aware song boundaries for `linesPerSlide`. Do not invent
a second paginator, global split settings, or `verseArrangement`-driven layout.

### Background staleness (ticket vs code today)

| Ticket claim                                    | Current code                                                                                                                                                                                                                                 |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Editor “may extend VRS-119 UI” for split rules  | **Stale.** `SplitRulesInspector` already edits/persists all four fields in `RegionVisibilityInspector.tsx` (~124–178), wired from `DisplayTemplateEditor.tsx` (~815–818). Only helper copy still says “arrives in VRS-124”.                  |
| `lyricsToSlides` is the production gap          | **Partially stale.** Production uses `lyricsToSlidesWithDisplayFit` → fit + `paginateGeneratedContent` (VRS-123). Gap is still blank-line split + `stripSectionMarkers` in `lyricsToSlides.ts` (~16–26); section parser unused on that path. |
| `parseSections`                                 | **Name drift.** Production API is `parseLyricsIntoSections` in `lyricsParser.ts`.                                                                                                                                                            |
| `verseArrangement` should drive two-line slides | **Clarify / out of scope.** Field is song metadata (DB / SongEditor / import). Product two-line behaviour is `splitRules.linesPerSlide` within section content, not arrangement replay. Arrangement-aware AI structure → VRS-211.            |
| No code reads `splitRules`                      | **Still true** for generation. Persist/normalize/variant-merge already work; `displayTemplates.test.ts` asserts resolve does not interpret them.                                                                                             |

### Blast radius

| Area                        | Paths / callers                                                                                                                                                                                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Types (read-only model)** | `DisplayTemplateSplitRules` / `DisplayTemplate.splitRules` / variant `splitRules` — `src/shared/displayTemplates/types.ts`. No model change expected.                                                                                                          |
| **New shared helper**       | `applySplitRules` under `src/shared/` (prefer `textMeasurement/` or small `displayTemplates/applySplitRules.ts`) — process-neutral; uses VRS-109 `textSegmenter` + VRS-156 `extractDocumentRange` / positions.                                                 |
| **Song generation**         | `lyricsToSlides` → section parse + optional `linesPerSlide` chunks; stamp `roleContent.section` from `ParsedSection.label` when present. Callers: `lyricsToSlidesWithDisplayFit`, `lyricsToSlidesWithFit`, sync `buildSongAgendaItem` / `addToAgendaBuilders`. |
| **Shared generated fit**    | `fitAndPaginateGeneratedPlainTextSlides` / `fitGeneratedPlainTextSlidesWithDisplayFit` — thread **variant-materialized** `splitRules` into pre-split before fit/paginate.                                                                                      |
| **Scripture generation**    | `scriptureSlidesWithDisplayFit` — same rules honouring on body (and secondary when present) so matrix templates with budgets apply consistently.                                                                                                               |
| **Legacy fit path**         | `lyricsToSlidesWithFit` — keep in sync with display-fit wiring (tests still call it).                                                                                                                                                                          |
| **Pagination**              | `paginateGeneratedContent` — **unchanged contract** as measurement-driven further split; may receive already-rule-capped pages. Do not duplicate break-tier logic inside rules.                                                                                |
| **Editor**                  | Update `SplitRulesInspector` copy only; optional positive-integer validation. No new inspector.                                                                                                                                                                |
| **Variant resolve**         | `materializeVariant` already merges `splitRules`. Generation must read rules from `resolveVariant(...).template`, not base-only.                                                                                                                               |
| **Authored exclusion**      | Native decks / elements / legacy layouts — **never** call `applySplitRules`. Extend allowlist/negative tests beside `textMeasurementBoundary.test.ts`.                                                                                                         |
| **Do not touch**            | VRS-156 authored overflow; VRS-211 lyric structure proposals; compositor live path; carousel (VRS-122); epic e2e (VRS-160).                                                                                                                                    |

**Callers of interfaces being introduced/changed**

- `applySplitRules` — generated fit wrappers (plain text, lyrics, scripture); unit tests.
- `lyricsToSlides` behaviour change — any caller of bare or display-fit lyrics builders.
- `SplitRulesInspector` copy — editor only.

### Duplication check

| Existing                                                                                         | Verdict                                                                                                               |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `paginateGeneratedContent` break tiers (verse → paragraph → sentence → clause → word → grapheme) | **Reuse for overflow only.** Rules are budget pre-splits; do not fork a second measurement paginator.                 |
| `parseLyricsIntoSections` / `stripSectionMarkers`                                                | **Reuse.** Section content already excludes marker lines; stop using strip-then-blank-line as the sole song splitter. |
| `textSegmenter` (VRS-109)                                                                        | **Reuse.** Word/sentence/grapheme budgets must go through segmenter, not naive `split(' ')`.                          |
| `extractDocumentRange` / DocumentPosition                                                        | **Reuse** for mark-safe splits on `RichTextDocument`.                                                                 |
| Global AppSettings split knobs                                                                   | **Rejected** (ticket).                                                                                                |
| `verseArrangement` as slide driver                                                               | **Rejected** this ticket.                                                                                             |
| New song compositor                                                                              | **Rejected.**                                                                                                         |

### Interface proposal

```ts
// src/shared — process-neutral
import type { DisplayTemplateSplitRules } from '../displayTemplates/types'
import type { RichTextDocument } from '../slideDocuments/types'

export interface ApplySplitRulesOptions {
  languageTag?: string | null
  /**
   * When true (song sections), treat each newline-delimited line as a unit for
   * linesPerSlide / maxLines. Default: count visual/newline lines in plain text.
   */
  lineMode?: 'newline'
}

/**
 * Upper-bound pre-split before VRS-120 fit / VRS-121 measurement pagination.
 * Empty / missing rules → [content] unchanged.
 * Never splits inside a grapheme; prefers word/sentence boundaries over mid-word
 * character cuts. Pathological tokens that exceed maxCharacters stay intact for
 * measurement pagination (grapheme break only as last resort if a hard rule must
 * emit more than one chunk and no word boundary exists — document in tests).
 * Marks: when input is RichTextDocument, slice via extractDocumentRange so
 * bold/highlight/outline stay on the correct ranges.
 */
export function applySplitRules(
  content: RichTextDocument | string,
  rules: DisplayTemplateSplitRules | undefined | null,
  options?: ApplySplitRulesOptions
): RichTextDocument[]
```

**Song pipeline (conceptual order)**

1. `parseLyricsIntoSections(lyrics)` → sections (or single unmarked verse).
2. Per section: apply `linesPerSlide` (and other rules) via `applySplitRules` on section content.
3. Emit `ProjectSlide[]` with body text + optional `roleContent.section = label` (markers never in body).
4. `fitGeneratedSlideGroup` → `paginateGeneratedContent` (may split further).

**Rule semantics (lock for implementation)**

| Field                        | Meaning                                                                       |
| ---------------------------- | ----------------------------------------------------------------------------- |
| `linesPerSlide`              | Preferred chunk size in newline lines (e.g. 2 → two-line verse slides).       |
| `maxLines`                   | Hard cap on lines per chunk (forces earlier split).                           |
| `maxWords` / `maxCharacters` | Hard caps via segmenter word count / grapheme-aware character budget.         |
| Multiple caps                | Split when **any** configured budget would be exceeded (AND of upper bounds). |
| `{}` / unset                 | No-op identity.                                                               |

**Authored:** `isAuthoredSlideExemptFromGeneratedPagination` paths and deck parsers must not import `applySplitRules`.

### Edge cases and failure modes

- Empty lyrics / empty section content → no slides or skip empty chunks.
- No section markers → one unmarked section (existing parser behaviour); blank-line splits may remain only when rules do not otherwise chunk (prefer: unmarked content still subject to `linesPerSlide` / max\* if set; if rules empty, keep today’s blank-line stanza split for unmarked plain lyrics to avoid surprise regression).
- Markers mid-content / unrecognised `[foo]` → existing parser fallbacks.
- Section header text (`[Verse]`) must not appear mid-slide body; labels go to role/section metadata only.
- RTL + emoji/ZWJ/combining marks — grapheme integrity via segmenter.
- Structured marks across a rule split — `extractDocumentRange` round-trip.
- Single token longer than `maxCharacters` — do not mid-word chop; leave for measurement or last-resort grapheme (see interface note).
- Invalid rule values (0, negative, NaN) — treat as unset; editor should prefer positive integers.
- Variant override of `splitRules` ignored if generation reads base template only — must use materialized variant.
- Scripture dual-column / secondary lockstep — apply rules without breaking VRS-121 verse-marker alignment assumptions; prefer pre-splitting primary (and secondary in lockstep) the same way pagination already maps ranges.
- Sync `lyricsToSlides` without template — section-aware split still OK; max\* no-ops without rules.

### Test plan

| Layer                        | Coverage                                                                                                                                                                                                          |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Unit — `applySplitRules`** | Identity on `{}`; `linesPerSlide: 2`; `maxLines` forces earlier split; `maxWords` / `maxCharacters`; multi-cap AND; emoji/grapheme; RTL sample; pathological long token; mark preservation on `RichTextDocument`. |
| **Unit — song**              | Marked lyrics → section boundaries; two-line slides when `linesPerSlide: 2`; markers absent from `slide.text`; `roleContent.section` when labelled; empty section skipped.                                        |
| **Unit — wiring**            | Display-fit / scripture paths pass variant `splitRules` into apply before paginate; empty builtins unchanged.                                                                                                     |
| **Unit — authored negative** | Parsers / compositor never import `applySplitRules`; extend boundary allowlist if new module is only imported from generated wrappers.                                                                            |
| **Quality gates**            | `npm run typecheck`, `npm run lint`, `npm test`.                                                                                                                                                                  |

### Split assessment

**Do not split.** Honouring `splitRules` + section-aware song chunking is one product concern.
Editor persistence already shipped (VRS-119); this ticket is behaviour only.
Defer arrangement replay and AI structure to VRS-211; defer epic fidelity suite to VRS-160.

---

## Implementation notes

**Updated:** 2026-08-31

### What shipped

- Added process-neutral `applySplitRules` in `src/shared/textMeasurement/applySplitRules.ts`
  (exported via `textMeasurement` / `shared/types`). Empty/invalid rules → identity; multiple
  caps AND together; grapheme-safe via `textSegmenter` + `extractDocumentRange`; prefers
  word/line boundaries; pathological long tokens stay intact (no mid-word chop).
- `lyricsToSlides` is section-aware via `parseLyricsIntoSections`; applies rules per section;
  stamps `roleContent.section` from labels; markers never in body. Unmarked + empty rules keep
  blank-line stanza split.
- Variant-materialized `splitRules` threaded into plain-text fit (`fitAndPaginateGeneratedPlainTextSlides`
  / `fitGeneratedPlainTextSlidesWithDisplayFit` / `lyricsToSlidesWithDisplayFit`) and scripture
  display-fit (`fitAndPaginateScriptureSlides`) **before** fit + `paginateGeneratedContent`.
- `SplitRulesInspector` helper copy updated (rules are active); positive-integer coercion.
- Tests: `applySplitRules.test.ts`, updated `lyricsToSlides` / display-fit / boundary audit.

### Quality gates

- `npm run typecheck` — pass (0 errors)
- `npm run lint` — pass (0 warnings after prettier fix)
- `npm test` — 203 passed, 1 skipped (1352 tests)

### Residuals / follow-ups (out of scope)

- `verseArrangement` replay / AI lyric structure → VRS-211
- Epic fidelity / a11y suite → VRS-160
- Sync `addToAgendaBuilders` still calls bare `lyricsToSlides` without template rules; production
  async paths use `lyricsToSlidesWithDisplayFit` which resolves materialized rules.
