# VRS-165 — Implement transcript-to-lyric evidence matching

**Ticket:** VRS-165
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
| VRS-127 | Complete |
| VRS-138 | Complete |
| VRS-163 | Complete |
| VRS-164 | Complete |

### Blast radius

| Area                                   | Change                                                        |
| -------------------------------------- | ------------------------------------------------------------- |
| `src/shared/lyricTracking/evidence/**` | New matcher types, lexical impl, feature cache, semantic stub |
| `src/shared/lyricTracking/replay/`     | Evidence-tracker adapter; harness accepts tracker factory     |
| `scripts/lyric-following-benchmark/`   | `--tracker evidence` option                                   |
| Tests                                  | `lyricEvidenceMatcher.test.ts`                                |

### Interface proposal

- `TranscriptWindow` — committed + provisional text, timestamps, languageTag
- `LyricCandidateScope` — `local` (neighbourhood) | `global` | explicit line IDs
- `LyricMatchEvidence` — structural IDs + lexical/orderedToken/semantic components + spans + scope + config version + latency
- `LyricEvidenceMatcher.match(window, document, scope)` — pure, bounded, deterministic
- Semantic adapter injectable but **disabled by default** (VRS-164 baseline did not justify enabling; ablations remain available)

### Latency budget (design decision)

Lexical match over a typical song (≤500 lines) with local window ≤16 and global cap ≤64: **p95 ≤ 5 ms** on CI Node (low-end proxy). Asserted in unit tests via synthetic timing floor (no wall sleeps).

### Edge cases

Empty window, provisional-only text, repeated identical lines (equal content scores), cache invalidation on `sourceRevision`, hard bounds on result count and cache size.

### Test plan

Unit tests for substitutions, contractions, punctuation, duplicates, provisional vs committed, empty/wrong-song, local==global when scope is full, cache bounds, deterministic tie order.

### Overall verdict

**Proceed** — evidence-only matcher; no Preview/Live mutation; VRS-166 owns temporal choice.

---

## Evidence matcher report (vs VRS-164 baseline)

**Tracker:** `evidence-matcher-v1` (lexical evidence; semantic disabled)  
**Corpus:** synthetic (`10` cases)

| Metric            | Baseline v1 | Evidence v1          |
| ----------------- | ----------- | -------------------- |
| Section accuracy  | 83.3%       | 83.3%                |
| Slide accuracy    | 83.3%       | 83.3%                |
| Line accuracy     | 43.3%       | 43.3%                |
| Abstention rate   | 85.0%       | 75.0%                |
| False advances    | 1           | 1                    |
| False matches     | 7           | 9                    |
| Match latency p50 | —           | 0 ms                 |
| Match latency p95 | —           | 1 ms (budget ≤ 5 ms) |

Semantic remains **disabled** — VRS-164 / this run do not show a measurable win that justifies embedding cost; adapter stub is ready for ablations.

---

## Implementation Review

### Iteration 1 — 2026-08-31

**Quality gates:** `npm run typecheck` 0 errors; `npm run lint` 0 warnings; `npm test` 1406 passed (1 skipped).

**Verdict:** **CHANGES_REQUIRED** — evidence imported `replay/orderedLines`; missing dropped/repeated-word tests.

### Iteration 2 — 2026-08-31

**Changes:** Moved `buildOrderedLyricPositions` to `src/shared/lyricTracking/orderedLines.ts`; added dropped/repeated ASR word tests. Bugbot: no bugs.

**Quality gates:** re-verified typecheck/lint/full test suite.

**Verdict:** **PASS**

---

## Completion summary

Merged via [PR #99](https://github.com/aoaye/versai-electron/pull/99). Pure `LexicalEvidenceMatcher` with lexical/ordered-token evidence, bounded cache, and harness adapter `evidence-matcher-v1`. Semantic scoring remains disabled by default. Temporal occurrence choice continues in VRS-166.
