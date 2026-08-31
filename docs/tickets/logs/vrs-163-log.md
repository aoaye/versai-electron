# VRS-163 — Introduce the canonical lyric tracking model

**Ticket:** VRS-163
**Epic:** 31 — Adaptive Lyric Following
**Status:** In review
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
