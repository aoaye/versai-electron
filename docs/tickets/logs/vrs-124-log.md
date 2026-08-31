# VRS-124 — Add configurable split rules

**Ticket:** VRS-124
**Epic:** 26 — Advanced Authoring & Display Design
**Status:** In review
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

---

## Implementation Review — Iteration 1

**Date:** 2026-08-31  
**Reviewer:** Independent agent (did not author the diff)  
**Overall verdict:** **CHANGES_REQUIRED**

### Quality gates (evidence)

| Gate                | Result            | Evidence                                   |
| ------------------- | ----------------- | ------------------------------------------ |
| `npm run typecheck` | PASS (0 errors)   | exit 0; `typecheck:node` + `typecheck:web` |
| `npm run lint`      | PASS (0 warnings) | exit 0                                     |
| `npm test`          | PASS              | 203 passed, 1 skipped, 1352 tests; exit 0  |

### Acceptance criteria verification

| AC                                                            | Verdict     | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `linesPerSlide: 2` → two-line song slides when sections allow | **Met**     | `lyricsToSlides.ts` ~48–74 applies `applySplitRules` per section; `applySplitRules.ts` `lineBudget` ~67–73. Tests: `chunks by linesPerSlide: 2`; `produces two-line slides when linesPerSlide is 2 within a section`.                                                                                                                                                                                                   |
| `maxLines` triggers splits before overflow measurement        | **Met**     | `lineBudget` takes `Math.min(maxLines, linesPerSlide)`; plain-text `fitAndPaginateGeneratedPlainTextSlides` calls `expandSlidesBySplitRules` at ~152 before fit/paginate. Tests: `maxLines forces earlier splits than linesPerSlide`; `applies maxLines before measurement as an earlier cap`; `fitAndPaginate applies splitRules before measurement pagination`.                                                       |
| Section headers never mid-slide unless template allows        | **Met**     | Section parse via `parseLyricsIntoSections`; marker text never in body; labels on `roleContent.section` (`lyricsToSlides.ts` ~44–74). No template flag today that allows mid-slide markers (vacuous). Tests: `uses section markers as boundaries…`; `section headers never appear mid-slide body`.                                                                                                                      |
| Bold/highlight/outline marks attached after split             | **Met**     | Chunks via `extractDocumentRange` (`applySplitRules.ts` ~220–248). Test: `preserves bold/highlight/outline marks across a split`.                                                                                                                                                                                                                                                                                       |
| Emoji/combining chars never split within a grapheme           | **Partial** | Emoji/ZWJ covered: `never splits inside an emoji / ZWJ grapheme cluster` + RTL sample. Code uses `segmentGraphemes` / word boundaries / intact-token fallback (`applySplitRules.ts` ~139–158, ~213–228). **No committed combining-character fixture** despite AC wording. Probe: adjacent combining marks stay intact as one pathological token (no mid-grapheme chop); spaced combining packs without orphan `\u0301`. |
| Native authored slides never call `applySplitRules`           | **Met**     | Import audit `applySplitRules is only imported from generated wrappers (not authored paths)`; authored parsers forbid the symbol; `expandSlidesBySplitRules` skips `isAuthoredSlideExemptFromGeneratedPagination` (~98–100). Test: `expandSlidesBySplitRules never rewrites authored slides`.                                                                                                                           |
| typecheck / lint / test                                       | **Met**     | See gates above.                                                                                                                                                                                                                                                                                                                                                                                                        |

### End-to-end path audit (claim vs behaviour)

- **Songs (wired):** `lyricsToSlidesWithDisplayFit` resolves variant-materialized rules → `lyricsToSlides` → fit/paginate. Production callers: `App.tsx`, `useAddToAgenda`. OK.
- **Plain text / other:** `expandSlidesBySplitRules` before fit; when fit context is null, still expands via `resolveGeneratedSplitRules` (`generatedPlainTextSlidesWithDisplayFit.ts` ~293–297). OK.
- **Scripture (gap):** `expandScriptureSlidesBySplitRules` runs only inside `fitAndPaginateScriptureSlides` when `resolveScriptureDisplayFit` succeeds. `buildScriptureSlidesWithDisplayFit` / `fitScriptureSlidesWithDisplayFit` **`if (!fit) return base`** (~366–367, ~387–388) — no rule expand. Plain-text counterpart still expands on `!fit`. Templates with non-`auto-fit`/`fixed` body (or missing DOM) therefore honour `splitRules` for songs/plain text but not scripture.
- **Sync residual (documented):** `addToAgendaBuilders` still calls bare `lyricsToSlides` without template rules.

### Seven dimensions

| Dimension    | Verdict              | Notes                                                                                                                                                                                                                        |
| ------------ | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX           | **PASS**             | Inspector copy updated (`RegionVisibilityInspector.tsx` ~158–160); positive-integer coercion; no new chrome (per ticket).                                                                                                    |
| Correctness  | **CHANGES_REQUIRED** | Song + plain-text ACs met. Scripture generation does not apply `splitRules` when display-fit context is unavailable — diverges from plain-text contract and the design-review “same rules honouring” requirement.            |
| Edge cases   | **PASS**             | Empty/invalid rules identity; empty sections skipped; whitespace-only → `[]`; pathological long token intact; authored exemption. Combining integrity holds in probe but uncommitted.                                        |
| Performance  | **PASS**             | Build/generation-time only; compositor boundary audits unchanged; no live-path measure/split.                                                                                                                                |
| Testing      | **CHANGES_REQUIRED** | Strong `applySplitRules` + lyrics + plain-text + authored import audit. Missing: combining-character fixture (AC5); no unit coverage of `expandScriptureSlidesBySplitRules` / scripture fit honouring rules before paginate. |
| Architecture | **PASS**             | Process-neutral shared helper; reuses `textSegmenter` + `extractDocumentRange`; does not fork `paginateGeneratedContent`. Minor: `lineMode` is accepted but never read (`applySplitRules.ts` ~11–18 vs ~192).                |
| Consistency  | **CHANGES_REQUIRED** | Plain-text `!fit` still applies rules; scripture `!fit` does not. Same product feature should not diverge by content type.                                                                                                   |

### Concrete fixes required

1. **Scripture `!fit` parity:** When `resolveScriptureDisplayFit` returns null, still resolve variant-materialized `splitRules` and run `expandScriptureSlidesBySplitRules` (mirror `fitGeneratedPlainTextSlidesWithDisplayFit` ~293–297) in `buildScriptureSlidesWithDisplayFit` and `fitScriptureSlidesWithDisplayFit`.
2. **AC5 fixture:** Add a combining-character unit test in `applySplitRules.test.ts` (e.g. `e\u0301` clusters under `maxCharacters`) asserting no orphan combining mark and grapheme-roundtrip per chunk.
3. **Scripture wiring test:** Unit-test that `expandScriptureSlidesBySplitRules` / `fitAndPaginateScriptureSlides` pre-chunks by `linesPerSlide`/`maxLines` before measurement pagination (fake measurer), including secondary lockstep when present.
4. **Optional cleanup:** Use or drop unused `lineMode` so the public options surface matches behaviour.

### Status

Ticket + `vrs-master` → **In review**. Do not mark Complete; do not open PR until Iteration 2 PASS.

---

## Implementation Review — Iteration 1 → fixes (Iteration 2)

**Date:** 2026-08-31  
**Status:** In review (awaiting Iteration 2 PASS review)

### Iteration 1 CHANGES_REQUIRED (summary)

| #   | Item                                                              | Dimension                 |
| --- | ----------------------------------------------------------------- | ------------------------- |
| 1   | Scripture `!fit` skipped `splitRules` (plain-text still expanded) | Correctness / Consistency |
| 2   | No combining-character fixture for AC5                            | Testing                   |
| 3   | No scripture wiring test for pre-chunk before pagination          | Testing                   |
| 4   | `lineMode` accepted but unread on public options                  | Architecture              |
| 5   | (Bugbot) Pre-marker lyrics dropped by `parseLyricsIntoSections`   | Correctness               |

### Iteration 2 fixes

1. **Scripture `!fit` parity** — Added `resolveScriptureSplitRules`. When `resolveScriptureDisplayFit` returns null, `buildScriptureSlidesWithDisplayFit` / `fitScriptureSlidesWithDisplayFit` still expand via `expandScriptureSlidesBySplitRules`. Non-`auto-fit`/`fixed` early return in `fitAndPaginateScriptureSlides` also expands by rules.
2. **Combining-character fixture** — `applySplitRules.test.ts`: NFD `e\u0301` clusters under `maxCharacters`; asserts no orphan `\u0301` and grapheme round-trip (spaced + packed).
3. **Scripture wiring tests** — `expandScriptureSlidesBySplitRules` / `fitAndPaginateScriptureSlides` pre-chunk by `linesPerSlide`/`maxLines` with fake measurer; secondary lockstep; `!fit` honouring rules.
4. **`lineMode`** — Honoured in `countLines` / `sliceSatisfies` (default `'newline'`).
5. **Pre-marker lyrics (Bugbot)** — `parseLyricsIntoSections` emits unmarked intro (empty label) for content before the first `[section]`; `deriveArrangementString` omits unlabeled intros; `lyricsToSlides` regression test.

### Quality gates (Iteration 2)

- `npm run typecheck` — pass (0 errors)
- `npm run lint` — pass (0 warnings)
- `npm test` — 203 passed, 1 skipped (1360 tests)

### Residuals

- Sync `addToAgendaBuilders` still calls bare `lyricsToSlides` without template rules (documented residual from Iteration 1).
- `verseArrangement` / epic fidelity → VRS-211 / VRS-160.
- Independent Iteration 2 review recorded below (**PASS**); ticket stays **In review** until ship workflow.

---

## Implementation Review — Iteration 2

**Date:** 2026-08-31  
**Reviewer:** Independent agent (did not author the diff)  
**Commits reviewed:** `98b7525` … `6225600` (branch `vrs-124` vs `main`, working tree clean)  
**Overall verdict:** **PASS**

### Quality gates (evidence)

| Gate                | Result            | Evidence                                      |
| ------------------- | ----------------- | --------------------------------------------- |
| `npm run typecheck` | PASS (0 errors)   | exit 0; `typecheck:node` + `typecheck:web`    |
| `npm run lint`      | PASS (0 warnings) | exit 0                                        |
| `npm test`          | PASS              | 203 passed, 1 skipped, **1360** tests; exit 0 |

### Iteration 1 → Iteration 2 fix verification

| #   | Required fix                                   | Verdict | Evidence                                                                                                                                                                                                                                                                       |
| --- | ---------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Scripture `!fit` still applies `splitRules`    | **Met** | `resolveScriptureSplitRules` (~215–231); `buildScriptureSlidesWithDisplayFit` / `fitScriptureSlidesWithDisplayFit` expand on `!fit` (~390–415); non-fit `sizeMode` early return expands (~241–243). Test: `honours splitRules when display-fit context is unavailable (!fit)`. |
| 2   | Combining-character AC5 fixture                | **Met** | `never splits combining-character graphemes mid-cluster` — NFD `e\u0301` spaced + packed under `maxCharacters: 2`; no orphan `\u0301`; grapheme round-trip.                                                                                                                    |
| 3   | Scripture wiring / pre-chunk before pagination | **Met** | Tests: `expandScriptureSlidesBySplitRules chunks primary by linesPerSlide`; `fitAndPaginateScriptureSlides pre-chunks by splitRules before measurement`; `pre-chunks secondary in lockstep…`.                                                                                  |
| 4   | Honour `lineMode` on public options            | **Met** | `countLines` / `sliceSatisfies` take `lineMode`; default `'newline'` (`applySplitRules.ts` ~66–76, ~102, ~205).                                                                                                                                                                |
| 5   | Pre-marker lyrics as unmarked intro (Bugbot)   | **Met** | `parseLyricsIntoSections` `flushUnmarkedIntro` (~75–92); `deriveArrangementString` omits empty labels; tests in `lyricsParser.test.ts` + `keeps pre-marker lyrics as slides (unmarked intro)`.                                                                                 |

### Acceptance criteria verification

| AC                                                            | Verdict | Evidence                                                                                                           |
| ------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------ |
| `linesPerSlide: 2` → two-line song slides when sections allow | **Met** | `lyricsToSlides.ts` ~48–74; test `produces two-line slides when linesPerSlide is 2 within a section`.              |
| `maxLines` triggers splits before overflow measurement        | **Met** | `lineBudget` min of caps; plain-text + scripture expand before paginate; tests for maxLines / scripture pre-chunk. |
| Section headers never mid-slide unless template allows        | **Met** | Section parse; markers not in body; `roleContent.section` for labels; pre-marker intro has no section stamp.       |
| Bold/highlight/outline marks attached after split             | **Met** | `extractDocumentRange` chunks; test `preserves bold/highlight/outline marks across a split`.                       |
| Emoji and combining-character fixtures never split grapheme   | **Met** | Emoji/ZWJ + combining NFD fixtures in `applySplitRules.test.ts`.                                                   |
| Native authored slides never call `applySplitRules`           | **Met** | Import audit allowlist; authored parsers forbid symbol; `expandSlidesBySplitRules` skips authored exemption.       |
| typecheck / lint / test                                       | **Met** | See gates above.                                                                                                   |

### End-to-end path audit

- **Songs:** `lyricsToSlidesWithDisplayFit` → variant rules → section-aware `lyricsToSlides` → fit/paginate. Pre-marker content retained as unmarked intro.
- **Plain text:** `expandSlidesBySplitRules` before fit; `!fit` still expands via `resolveGeneratedSplitRules`.
- **Scripture:** Parity restored — expand on fit path, on non-fit `sizeMode`, and when display-fit resolve is null; secondary lockstep covered by tests.
- **Residual (documented, out of scope):** sync `addToAgendaBuilders` bare `lyricsToSlides` without template rules; `verseArrangement` → VRS-211.

### Seven dimensions

| Dimension    | Verdict  | Notes                                                                                                                                                             |
| ------------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX           | **PASS** | Inspector copy + positive-integer coercion; rules active as product expects; no new chrome.                                                                       |
| Correctness  | **PASS** | All ACs met; Iteration 1 scripture `!fit` gap closed; pre-marker lyrics no longer dropped.                                                                        |
| Edge cases   | **PASS** | Empty/invalid rules identity; empty sections; whitespace → `[]`; pathological token; combining/emoji; unmarked intro; authored exemption.                         |
| Performance  | **PASS** | Generation-time only; no compositor/live-path measure or split.                                                                                                   |
| Testing      | **PASS** | Combining fixture, scripture wiring + `!fit` + secondary lockstep, pre-marker regressions; production modules imported.                                           |
| Architecture | **PASS** | Shared `applySplitRules`; no second paginator; `lineMode` matches behaviour; process-neutral helper.                                                              |
| Consistency  | **PASS** | Scripture `!fit` mirrors plain-text; sizeMode early-return on scripture also expands (plain-text public `!fit` path still covers non-fit modes via resolve-null). |

### Status

Ticket remains **In review**. Do not mark Complete in this review. Implementation review PASS — ticket may ship (open PR / merge per workflow when ready).

---

## Post-PASS fix — scripture `:rN` verse-click navigation

**Date:** 2026-08-31  
**Trigger:** Bugbot HIGH — `expandScriptureSlidesBySplitRules` rewrote ids to `${baseId}:rN` without `sourceSlideId`, and `resolvePaginatedSlideId` only knew base / `:pN`, so ScriptureViewer verse-click missed the first chunk when split rules were active.

### Changes

1. Stamp `sourceSlideId: slide.sourceSlideId ?? slide.id` on each split-rule chunk.
2. Extend `resolvePaginatedSlideId` to resolve `:r0`, `:r0:p*`, any `:r*`, and `sourceSlideId` starting with `${baseId}:r`.
3. Tests: `maps base ids to :r0 after split-rule expand` and `maps base ids to :r0:p0 when split rules and measurement pages combine`.

### Quality gates

| Gate                | Result          | Evidence                              |
| ------------------- | --------------- | ------------------------------------- |
| `npm run typecheck` | PASS (0 errors) | exit 0                                |
| `npm run lint`      | PASS            | exit 0                                |
| `npm test`          | PASS            | 203 passed, 1 skipped, **1362** tests |

---

## Completion Summary

Merged via [PR #95](https://github.com/aoaye/versai-electron/pull/95).

Delivered shared `applySplitRules` as a budget pre-split before VRS-120/121 measurement pagination for songs (section-aware), plain-text, and scripture (including `!fit` and secondary lockstep). SplitRulesInspector copy/validation wired; authored decks remain exempt. Iteration 1→2 closed scripture `!fit`, combining fixtures, `lineMode`, and pre-marker unmarked intros. Post-PASS fixed verse-click for `:rN` / `:rN:pN` via `resolvePaginatedSlideId` + `sourceSlideId` on expand.

**Issues:** Bugbot HIGH on `:rN` id navigation — fixed before merge. Sync agenda path still calls bare `lyricsToSlides` without template rules (known residual, out of this ticket’s primary generated-fit path).

**Gates at ship:** typecheck 0 · lint 0 · 203 suites / 1362 tests.
