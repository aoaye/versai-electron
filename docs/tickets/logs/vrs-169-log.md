# VRS-169 — Calibrate lyric tracking and expose diagnostics

**Ticket:** VRS-169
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
| VRS-164 | Complete |
| VRS-168 | Complete |

### Scope decision (synthetic-first)

In-repo calibration uses the checked-in VRS-164 synthetic corpus only. Consented local sessions are not present; **Suggestions Only** may PASS on synthetic gates with documented weak cases; **auto-select** and **auto-display** remain **BLOCKED** for VRS-171.

### Blast radius

| Area                                                     | Change                                    |
| -------------------------------------------------------- | ----------------------------------------- |
| `src/shared/lyricTracking/diagnostics/**`                | Trace records, redaction, export builders |
| Coordinator ring buffer + queue/latency                  | Async, off Live path                      |
| IPC `lyricTracking:getDiagnostics` / `recordOperatorCue` | Read-only + cue diagnostics               |
| Settings gate + `LyricTrackingDiagnosticsPanel`          | Developer/diagnostics flag                |
| Benchmark CLI thresholds                                 | Fail on regression                        |
| Ticket log                                               | Calibration report + PASS/BLOCKED         |

### Interface proposal

- `LyricDiagnosticTrace` — transcript/evidence/transition/suggestion/operator outcome + stage latencies
- Bounded ring buffer (e.g. 64) on coordinator; coalesce overwrite counts exposed
- `LyricDiagnosticsSnapshot` for IPC (redacted by default)
- Export JSON: redacted default; `includeRawText` requires explicit flag
- `thresholds.json` for `adaptive-tracker-v1` aggregate floors

### Overall verdict

**Proceed**

---

## Calibration report

**Date:** 2026-08-31  
**Command:** `npm run benchmark:lyric-following -- --tracker adaptive-tracker-v1`  
**Tracker / policy:** `adaptive-tracker-v1`, `LYRIC_TRACKER_POLICY_VERSION = 1`  
**Fixture:** `scripts/lyric-following-benchmark/fixtures/synthetic-corpus.json`  
**Provenance:** synthetic (licence-safe worship-style lyrics; no private recordings)  
**Hardware profile:** Node CLI on Linux (developer workstation) — not field ASR hardware  
**Thresholds file:** `scripts/lyric-following-benchmark/thresholds.json` → **PASS**

### Aggregate (`adaptive-tracker-v1`)

| Metric                  | Value                                  |
| ----------------------- | -------------------------------------- |
| Section accuracy        | 66.7%                                  |
| Slide accuracy          | 96.7%                                  |
| Line accuracy           | 63.3%                                  |
| Tracking coverage       | 63.3%                                  |
| Abstention rate         | 100.0% (metric as reported by harness) |
| False advances          | 0                                      |
| False matches           | 5                                      |
| Mean transition latency | 50.0 ms                                |
| Mean reacquisition      | 0.0 ms                                 |
| Match latency p50 / p95 | 0 / 1 ms                               |
| Confidence calibration  | 99.3%                                  |

### Per-case

| Case              | Line accuracy | False advances | False matches | Notes                       |
| ----------------- | ------------- | -------------- | ------------- | --------------------------- |
| clean-progression | 33.3%         | 0              | 2             | Weak line alignment         |
| asr-substitutions | 100%          | 0              | 0             |                             |
| repeated-chorus   | 0%            | 0              | 1             | Occurrence ambiguity        |
| skipped-verse     | 100%          | 0              | 0             |                             |
| ad-lib            | 100%          | 0              | 0             |                             |
| instrumental      | 100%          | 0              | 0             |                             |
| manual-jump       | 0%            | 0              | 1             | Needs operator re-anchor    |
| wrong-song        | 100%          | 0              | 0             |                             |
| global-reacquire  | 0%            | 0              | 1             | Weak reacquisition accuracy |
| punctuation-case  | 100%          | 0              | 0             |                             |

Missing vs ticket case list: no consented noisy-vocal / mid-song-start field sessions; synthetic corpus covers the closest equivalents (asr-substitutions, global-reacquire, etc.).

### Capability gates

| Capability            | Decision                     | Rationale                                                                                                                       |
| --------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Suggestions Only      | **AVAILABLE (uncalibrated)** | Operator confirmation prevents automatic Preview/Live mutation. The historical synthetic threshold result is invalidated below. |
| Auto-select (Preview) | **BLOCKED**                  | No consented service/rehearsal calibration; false matches and weak reacquisition/chorus cases remain.                           |
| Auto-display (Live)   | **BLOCKED**                  | Same as auto-select; Live mutation requires field-proven gates (VRS-171).                                                       |

### Known weak cases

- `clean-progression`, `repeated-chorus`, `manual-jump`, `global-reacquire` — line accuracy 0–33% and/or false matches.
- Field ASR noise/latency not measured on this hardware profile.

### Divergence from plan

- Diagnostics panel ships latest-trace + queue/latency (not full multi-filter explorer) — enough for calibration and developer triage.
- Cue operator action recorded via `lyricTracking:recordOperatorCue` (fire-and-forget); does not mutate tracker.
- Operator/display outcomes are separate ring-buffer rows correlated via `parentTraceId` to the latest evidence/suggestion trace; `displayedSlideId` records Preview cue or Live factual slide when present.

---

## Implementation review — iteration 2

**Date:** 2026-08-31

| Dimension    | Verdict                                                        |
| ------------ | -------------------------------------------------------------- |
| UX           | PASS                                                           |
| Correctness  | PASS (correlated parentTraceId chain; factual reanchor traced) |
| Edge cases   | PASS                                                           |
| Performance  | PASS                                                           |
| Testing      | PASS                                                           |
| Architecture | PASS                                                           |
| Consistency  | PASS                                                           |
| Security     | PASS (iteration 1; no medium+)                                 |
| Bugbot       | Addressed                                                      |

**Overall:** **PASS**

Quality gates at implementation time: `npm run typecheck`, `npm run lint`, `npm test` (1448 passed).
`benchmark:lyric-following -- --tracker adaptive-tracker-v1` printed Thresholds PASS, but the
post-completion audit below invalidated that result as calibration evidence.

---

## Completion summary

**Merged:** 2026-08-31 as PR #103 (`fbb1e56`).

Shipped opt-in lyric tracking diagnostics (settings gate), redacted-by-default export with raw-text
consent, coordinator ring-buffer traces correlated via `parentTraceId`/`displayedSlideId`, and
synthetic threshold regression infrastructure. Suggestions Only remains available because every cue
requires operator confirmation; auto-select and auto-display remain BLOCKED for VRS-171.

**Post-completion methodology correction (2026-08-31):**

Only the checked-in synthetic corpus ran; no consented local session or packaged-hardware matrix
ran. The audit also found that `runLyricFollowingHarness` reuses one adaptive tracker across cases
while each case restarts at `tMs = 0`. Later reset commands can be rejected as out-of-order,
corrupting later-case predictions and allowing empty scoring paths to default to perfect values.
The historical threshold PASS is therefore invalid as release-calibration evidence.

The scorer also has known limitations: endpoint-only interval sampling, macro-averaging cases with
different sample counts, `trackingCoverage` duplicating line accuracy, no-sample
transition/reacquisition latency appearing as zero, and a confidence score that does not use actual
position correctness for TRACKING intervals. In particular, the historical 100% abstention, 0 ms
reacquisition, and 99.3% confidence-calibration values must not be interpreted literally.

Auto-select and Auto-display remain BLOCKED pending corrected metrics, decision-level simulation,
held-out consented field data, packaged-target contention tests, and shadow/canary evidence. Full
methodology and metric definitions are documented in
`scripts/lyric-following-benchmark/README.md`.
