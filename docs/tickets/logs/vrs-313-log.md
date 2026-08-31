# VRS-313 — Repair lyric-following replay validity

**Ticket:** VRS-313
**Epic:** 50 — Live Intelligence Recovery & Calibration
**Status:** Complete
**Updated:** 2026-08-31

---

## Design Review

### Iteration 1

**Date:** 2026-08-31
**Verdict:** **CHANGES_REQUIRED**

The ticket is one coherent benchmark-validity repair and does not change the live tracker,
coordinator, IPC, renderer, Preview, or Live paths. Implementation was paused because the proposed
v2 metric/report contract did not yet freeze enough semantics to avoid replacing one misleading
report with another.

#### Blast radius

- Replay contracts, harness, virtual clock, scoring, report, validation, adapters, and synthetic
  fixtures under `src/shared/lyricTracking/replay/`.
- CLI, strict threshold evaluation, checked-in JSON fixture, reports, and methodology under
  `scripts/lyric-following-benchmark/`.
- Direct replay callers in lyric replay, evidence matcher, adaptive tracker, diagnostics, CLI, and
  threshold tests.
- No production live-runtime interface outside replay adapters may change.

#### Duplication check

Reuse tracker constructors, canonical lyric document construction, ordered-position helpers, stable
serialization, Zod fixture validation, and adaptive tracker command receipts. No existing
duration-weighted scorer, abstention confusion matrix, censored-latency aggregator, Brier score, or
ECE implementation exists. The TypeScript and checked-in JSON synthetic corpora are currently
duplicated without enforced parity.

#### Required interface decisions

- Construct one tracker per case through a `LyricFollowingTrackerFactory`; reject factories that
  return a previously used identity.
- Return an explicit accepted/rejected reset receipt with timestamp and source revision.
- Version fixture, metric, report, threshold, and semantics IDs together.
- Treat predictions as piecewise constant, report uncovered duration explicitly, and use `null` for
  undefined ratios.
- Represent transition/recovery attempts as recovered or right-censored records.
- Compute Brier/ECE from actual correctness with fixed bins and report bin/sample weights.
- Add validated scenario classes, per-class aggregates, and worst-case outputs.

#### Edge cases and failure modes

Factory identity reuse; rejected/wrong-revision reset; empty/late/equal-time predictions; boundary,
gap, overlap, and zero-duration labels; absent populations; multiple acceptable positions;
recovery exactly at/after censor time; invalid confidence/latency; fixture parity drift; and
threshold/report version, semantics, tracker, missing-metric, or minimum-sample mismatch must all
fail explicitly.

#### Test plan

- Unit: lifecycle isolation, adapter reset receipts, order invariance, duration integration,
  coverage versus accuracy, abstention precision/recall, censored recovery, null denominators,
  Brier/ECE, weighted/per-class aggregation, and strict threshold compatibility.
- Integration: TypeScript/JSON fixture byte and semantic parity; every tracker over both sources;
  every labelled duration represented.
- CLI: v2 JSON/Markdown, invalid fixture/threshold/semantics/sample failures, and
  `--thresholds none` synthetic-only output.
- Regression: existing lyric panel/view-model/automation suites prove no Preview/Live behavior
  change. No new Electron UI e2e is warranted.

#### Resolution required before implementation

Amend VRS-313 with the frozen contracts above, then rerun design review. No code implementation
begins on this verdict.

### Iteration 2

**Date:** 2026-08-31
**Verdict:** **CHANGES_REQUIRED**

The revised ticket resolved lifecycle isolation, reset receipts, interval/null intent, strict
versioning, calibration direction, synthetic labelling, and the live-runtime boundary. Implementation
remained paused because eight details were still ambiguous: closed scenario taxonomy and worst-case
selection; equal-timestamp precedence and REACQUIRING duration treatment; abstention truth/prediction
populations; transition start/target/censor rules; uncovered calibration treatment; minimum-gate
units; canonical byte/report parity exclusions; and provenance-derived evidence designation for
non-synthetic custom fixtures.

### Iteration 3

**Date:** 2026-08-31
**Verdict:** **CHANGES_REQUIRED**

The second revision closed those broad gaps but still needed exact corrections before code:
Brier/ECE worst-case direction; operator-before-transcript and within-kind equal-time ordering;
threshold field names/units; touching-interval transition adjacency; REACQUIRING truth versus
prediction treatment; required recovery target/correct TRACKING success; and the invariant wording
so replay-core edits are allowed while live runtime remains unchanged.

### Iteration 4

**Date:** 2026-08-31
**Verdict:** **PROCEED**

The frozen design now resolves lifecycle, scenario, interval, equal-time, abstention, transition,
recovery, calibration, aggregation, threshold-unit, parity, evidence-designation, and scope
semantics. VRS-313 remains one replay-evidence validity concern. Implementation may begin; production
live tracker/coordinator/IPC/renderer/Preview/Live behavior is invariant.

## Implementation Review

### Iteration 1

**Date:** 2026-08-31
**Verdict:** **CHANGES_REQUIRED**

The first implementation review found five contract defects: threshold evaluation did not parse the
complete report before reading fields; adaptive/evidence parity tests masked runtime latency instead
of separating it from deterministic evidence; per-scenario latency percentiles could be omitted by
the aggregation caller; nested fixture objects were not strict; and TRACKING/REACQUIRING targets did
not require non-empty line IDs. It also identified missing effective tests for calibration bins,
null denominators, worst-case tie-breaking, within-kind event order, and strict compatibility
mutations.

#### Fixes applied

- Threshold evaluation now strictly parses the entire report and thresholds before comparisons;
  missing, unknown, malformed, incompatible, and null required metric mutations fail closed.
- Processing latency is an explicit observation with `runtime` and `disabled` modes. Runtime mode
  retains raw samples and computes count, total, mean, p50, and p95 at case, scenario, and aggregate
  levels. Deterministic parity excludes only these marked observations, their derived worst cases,
  and the normalized fixture path.
- Aggregation derives latency summaries only from required per-case observation samples; callers can
  no longer supply or omit a separate sample array.
- Every nested fixture schema is strict, and TRACKING/REACQUIRING acceptable entries require a
  non-empty `lineId`.
- Regression coverage now exercises report/threshold mutation failures, all nested fixture levels,
  ECE boundaries and weights, null ratios/percentiles, lexical worst-case ties, and exact
  operator/transcript within-kind ordering.

The ticket remains **In progress** pending a fresh full implementation review verdict.

### Iteration 2

**Date:** 2026-08-31
**Verdict:** **CHANGES_REQUIRED**

The first fix pass resolved structural strictness, portable deterministic reports, explicit runtime
latency mode, per-class latency retention, bounded interval traversal, and much of the failure
matrix. Both reviewers still found the report trust boundary unsafe: derived case/class/aggregate/
worst-case values were not recomputed, so forged evidence could pass thresholds. Additional findings
were uncoupled tracker ID/factory provenance, repeated scenario filtering, incomplete ECE/attempt
semantic validation/tests, overbroad deterministic projection, under-measured fallback matcher
latency with operator zeros, leftover runtime artifacts, and missing accepted-wrong-revision reset
coverage. No PR or capability decision is allowed on this verdict.

### Iteration 3

**Date:** 2026-08-31
**Verdict:** **CHANGES_REQUIRED**

Static gates and 215 suites / 1,500 tests passed, and prior structural/complexity/artifact findings
were largely fixed. Adversarial review nevertheless proved that case weights and Brier inputs could
be forged consistently because reports lacked sufficient scored-segment evidence for independent
recomputation. It also found that custom factories could claim reserved tracker IDs, in-memory
fixtures bypassed parser validation, runtime timing ended before full adapter processing, and the
existing matcher latency test was vacuous in disabled mode. Implementation must make report values
derivable from recorded evidence, validate both fixture entry paths, reserve built-in tracker
identity, time the complete transcript adapter call, and restore an effective runtime assertion.

### Iteration 4

**Date:** 2026-08-31
**Verdict:** **CHANGES_REQUIRED**

Numeric evidence recomputation, fixture validation, reserved tracker identity, full adapter timing,
performance, and the latency regression passed with 215 suites / 1,501 tests. The remaining trust
boundary omitted case ID/scenario class from primitive scoring evidence and used the weaker base
ground-truth schema, allowing coordinated identity/class changes and line-less TRACKING evidence.
The CLI also compared raw output strings, allowing normalized equivalent paths to place runtime
artifacts in the checked-in report directory. Bind identity/class to scoring evidence, apply the same
semantic target validation as fixtures, normalize/contain output paths, and add adversarial tests.

#### Fixes applied after iteration 4

- Outer/evidence `caseId` and `scenarioClass` must already match, and report scoring evidence uses the
  same semantic ground-truth validation as fixtures, including non-empty TRACKING/REACQUIRING line
  targets. Normalized/symlinked runtime output paths under the checked-in reports directory are
  rejected.
- Report parsing continues to validate **internal evidence consistency**, not cryptographic
  authenticity. Fixture-bound `expectedCaseIdentities` in `thresholds.v2.json` are now required so
  coordinated label forgery that remains internally consistent still fails synthetic regression
  gates.

#### Fixes applied

- Bound `caseId` and `scenarioClass` into every primitive evidence envelope and require exact equality
  with the outer metric before independent rescoring.
- Reused fixture ground-truth semantic validation for report evidence, including positive ordered
  non-overlapping intervals, non-empty positions, and mandatory non-empty `lineId` targets for
  TRACKING and REACQUIRING.
- Added coordinated outer identity/class mutation tests and forged line-less report evidence tests.
- Canonicalized prospective output paths through existing ancestors and rejected every runtime
  destination contained in the checked-in report directory, including dot segments, absolute
  equivalents, and safely detectable symlink aliases.
- Documented that semantic validation establishes internal evidence consistency rather than
  cryptographic authenticity.
- Preserved selective deterministic projection and the no-runtime-artifact policy.

### Iteration 5

**Date:** 2026-08-31
**Verdict:** **PASS**

Post–iteration-4 CLI/Bugbot findings were fixed before this review:

- With `processingLatency.mode === 'disabled'`, threshold evaluation skips null p95 / sample-count /
  max-p95 gates and enforces them only for `runtime`. Disabled adaptive + `thresholds.v2.json` PASS.
- `findAttempt` uses piecewise-constant carry-forward at the interval start and requires TRACKING plus
  line match for success; non-TRACKING matching predictions cannot report `0 ms` success. Unit tests
  cover carry-forward credit and non-TRACKING rejection. Checked-in v2 reports regenerated.

Independent reviewers:

- Bugbot ([Bugbot](b73c3755-e5d6-4e0b-9b93-cc3814d330f6)): no bugs.
- General implementation review ([Impl review VRS-313](34335e11-ee91-4e2a-a019-178f8ec0f51a)): all
  seven dimensions PASS; acceptance criteria cited to code and tests.

Quality gates on this branch:

- `npm run typecheck` — PASS
- `npm run lint` — PASS
- `npm test -- --runInBand` — 215 suites / 1508 tests passed (1 skipped)

Ticket moved to **In review** for PR. Complete after merge to `main`.

## Completion Summary

Merged via [PR #109](https://github.com/aoaye/versai-electron/pull/109) (`37d5971` → `main` as `38815d1`).

Shipped a v2 lyric-following replay contract only (no live tracker/coordinator/IPC/renderer
changes):

- Case-scoped tracker factory with accepted reset receipts and order-invariant harness runs.
- Duration-weighted tracking/abstention scoring, REACQUIRING/transition attempts with right-censored
  latency, and TRACKING+line-match success semantics with piecewise carry-forward.
- Actual-correctness Brier/ECE (ten fixed bins), null denominators, per-class/worst-case aggregates.
- Report parsing that independently rescores primitive evidence; fixture-bound
  `expectedCaseIdentities`; synthetic-regression designation only.
- Explicit `--measurement disabled|runtime` latency observation; runtime outputs cannot land under
  checked-in `reports/`.
- Fixture/report/threshold v2 assets and regenerated deterministic checked-in reports.

Issues resolved during implementation review: forged derived metrics, reserved tracker identity,
path-guard bypasses, disabled-mode latency threshold false fails, and non-TRACKING false `0 ms`
attempt success. Design review took four iterations to freeze contracts; implementation review five
iterations to PASS.

Gates at merge: typecheck, lint, and `npm test -- --runInBand` (215 suites / 1508 passed); CI
`build-and-test` green on the PR.
