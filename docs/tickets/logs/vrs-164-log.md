# VRS-164 — Build the lyric-following replay and evaluation harness

**Ticket:** VRS-164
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
| VRS-138 | Complete |
| VRS-163 | Complete |

### Blast radius

| Area                                   | Change                                                                     |
| -------------------------------------- | -------------------------------------------------------------------------- |
| `src/shared/lyricTracking/replay/**`   | Fixture schemas, virtual clock, lexical baseline, interval metrics, report |
| `scripts/lyric-following-benchmark/**` | CLI runner + checked-in synthetic corpus JSON                              |
| `package.json`                         | `benchmark:lyric-following` script                                         |
| Tests                                  | `lyricFollowingReplay.test.ts`                                             |

### Interface proposal

- `LyricFollowingFixtureBundle` — versioned corpus with VRS-138 snapshot events + ground-truth intervals
- `LyricFollowingTracker` — production-facing adapter interface (VRS-165 implements matcher)
- `LexicalBaselineTracker` — deliberate simple baseline for this ticket
- `replayFixtureCase` — virtual-clock runner (no sleeps)
- `runLyricFollowingHarness` — scores + stable JSON/Markdown report

### Edge cases

Tied timestamps (operator before transcript), invalid fixtures exit non-zero, empty committed text, wrong-song abstention, manual jump reacquisition.

### Test plan

Unit tests for validation, determinism, corpus coverage, interval scoring separation.

### Overall verdict

**Proceed** — measurement gate before VRS-165 matcher work.

---

## Lexical baseline report (initial run)

**Tracker:** `lexical-baseline-v1`  
**Corpus:** synthetic (`10` cases, CC0 fixture text)

| Metric                  | Aggregate |
| ----------------------- | --------- |
| Section accuracy        | 83.3%     |
| Slide accuracy          | 83.3%     |
| Line accuracy           | 43.3%     |
| Tracking coverage       | 43.3%     |
| Abstention rate         | 85.0%     |
| False advances          | 1         |
| False matches           | 7         |
| Mean transition latency | 160 ms    |
| Mean reacquisition      | 0 ms      |
| Mean processing latency | 0 ms      |
| Confidence calibration  | 55.2%     |

Run locally: `npm run benchmark:lyric-following`

---

## Completion summary

Merged via [PR #98](https://github.com/aoaye/versai-electron/pull/98). Shared replay schemas, virtual-clock runner, interval metrics, and `scripts/lyric-following-benchmark` CLI ship a synthetic CC0 corpus and lexical baseline report. Production matcher work continues in VRS-165.
