# VRS-166 — Implement the adaptive lyric tracker state machine

**Ticket:** VRS-166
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
| VRS-165 | Complete |

### Blast radius

| Area                                  | Change                                                     |
| ------------------------------------- | ---------------------------------------------------------- |
| `src/shared/lyricTracking/tracker/**` | Pure FSM: modes, policy, commands, reducer, predicted-next |
| `src/shared/lyricTracking/replay/`    | Adaptive tracker adapter; harness `adaptive-tracker-v1`    |
| CLI                                   | `--tracker adaptive-tracker-v1`                            |
| Tests                                 | Transition-table + bounded-history property tests          |

### Interface proposal

- `LyricTrackerMode`: `IDLE | TRACKING | AD_LIB | INSTRUMENTAL | UNCERTAIN | REACQUIRING`
- `LyricTrackerCommand` — reset, evidence, silence, manual_anchor, song_revision, end_song
- `AdaptiveLyricTracker.apply(command)` → immutable snapshot + optional transition
- Versioned `LyricTrackerPolicy` with enter/leave hysteresis, min dwell, forward/repeat priors, max backward steps, anchor incumbency window
- Replay adapter maps FSM → `LyricFollowingTracker` without Live/Preview mutation

### Edge cases

Repeated chorus occurrence priors, AD_LIB/INSTRUMENTAL keep last anchor, UNCERTAIN/REACQUIRING abstain, manual anchors outrank AI, out-of-order timestamps ignored, bounded history.

### Test plan

Transition-table unit tests, deterministic replay, chorus disambiguation, multi-hour history bound, harness smoke with `adaptive-tracker-v1`.

### Overall verdict

**Proceed** — pure shared FSM; VRS-167 owns live wiring.

---

## Adaptive tracker report (initial)

**Tracker:** `adaptive-tracker-v1`  
**Corpus:** synthetic (`10` cases)

| Metric            | Value |
| ----------------- | ----- |
| Section accuracy  | 56.7% |
| Slide accuracy    | 86.7% |
| Line accuracy     | 33.3% |
| Abstention rate   | 75.0% |
| False advances    | 0     |
| False matches     | 10    |
| Match latency p95 | 1 ms  |

Priors reduce false advances vs evidence-only (1 → 0). Line accuracy remains a VRS-169 threshold concern; FSM correctness is the ticket claim.

---

## Implementation Review

### Iteration 1 — 2026-08-31

**Quality gates:** typecheck 0; lint 0; test 1416 passed (1 skipped).

**Verdict:** **CHANGES_REQUIRED** — OOO ignore rewound `lastEventMs`; missing reacquire/hold assertions.

### Iteration 2 — 2026-08-31

**Changes:** OOO path no longer mutates state; added reacquire, hold-line, and clock-preservation tests. Bugbot high finding fixed.

**Quality gates:** adaptive suite 10/10; lint clean.

**Verdict:** **PASS**

---

## Completion summary

Merged via [PR #100](https://github.com/aoaye/versai-electron/pull/100). Pure `AdaptiveLyricTracker` FSM with hysteresis, dwell, occurrence priors, and manual anchors. Live orchestration continues in VRS-167.
