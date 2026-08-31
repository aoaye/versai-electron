# VRS-163 — Introduce the canonical lyric tracking model

**Ticket:** VRS-163
**Epic:** 31 — Adaptive Lyric Following
**Status:** Complete
**Updated:** 2026-08-31

---

## Design Review

**Date:** 2026-08-31
**Verdict:** **Proceed**

### Blocker status

| Ticket  | Status   |
| ------- | -------- |
| VRS-093 | Complete |

### Blast radius

| Area                                           | Change                                                      |
| ---------------------------------------------- | ----------------------------------------------------------- |
| `src/shared/lyricTracking/**`                  | New types + pure builder                                    |
| `src/shared/lyrics/parseLyricsIntoSections.ts` | Shared parser (renderer re-exports)                         |
| `lyricsToSlides.ts`                            | Uses shared builder; adds `buildLyricsToSlidesWithTracking` |
| `lyricsSlidesWithDisplayFit.ts`                | Adds `lyricsToSlidesWithDisplayFitAndTracking`              |
| Tests                                          | `lyricTracking.test.ts` + existing lyrics characterization  |

### Interface proposal

- `LyricTrackingDocument` with definitions, occurrences, lines, slides lookup maps
- `buildLyricsSlidesAndTracking` — one parse → slides + document
- `attachTrackingToFinalSlides` — remap after fit/pagination using `sourceSlideId`
- ID invariants: definition by `(type, content hash)`; occurrence by parse index; line by `(occurrence, lineIndex)`

### Edge cases

Empty lyrics, unmarked intro, repeated sections, duplicate line text, blank sections, CRLF (via `\n` split), revision change on edit/rules.

### Test plan

Unit tests for definitions/occurrences/lines, determinism, characterization parity with `lyricsToSlides`.

### Overall verdict

**Proceed** — single concern; extend existing pipeline without second parser.

---

## Implementation Review

### Iteration 1 — 2026-08-31

**Verdict:** **CHANGES_REQUIRED** (Edge cases, Testing)

Gaps: unmarked lyric tracking assertions, blank-section and CRLF fixtures per ticket plan.

### Iteration 2 — 2026-08-31

**Changes:** Added unmarked stanza, blank-section, CRLF, and malformed-marker tracking tests; normalized `\r\n`/`\r` in shared parser.

**Quality gates:** `npm run typecheck` 0 errors; `npm run lint` 0 warnings; `npm test` 1384 passed (1 skipped).

**Verdict:** **PASS** — all seven dimensions pass; acceptance criteria verified.

**Bugbot (iteration 2):** Split-rule chunks could map to line 0 — fixed in `sectionSlideChunks.ts` with trimmed matching and sequential cursor fallback; test added.

---

## Completion summary

Merged via [PR #97](https://github.com/aoaye/versai-electron/pull/97). Shared `LyricTrackingDocument` types and `buildLyricsSlidesAndTracking` now produce slides and tracking from one parse; `parseLyricsIntoSections` lives in `src/shared/lyrics/`. Display-fit and fit paths remap tracking after pagination via `attachTrackingToFinalSlides`. Preview and agenda pass `songId` / `songUpdatedAt`. Fourteen unit tests cover invariants, edge cases, split-rule line ranges, and pagination remapping. All quality gates green on merge.
