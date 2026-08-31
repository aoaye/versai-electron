# Lyric-following replay benchmark v2

This deterministic offline harness evaluates lyric-matching and tracking against timestamped
transcript/operator fixtures. It does not process audio, exercise Electron IPC or presentation
output, or establish that Auto-select/Auto-display are safe. Synthetic results are regression
evidence only.

## Commands

```bash
# Validate canonical fixture byte parity and schema
npm --prefix scripts/lyric-following-benchmark run benchmark:validate

# Run each checked-in tracker
npm run benchmark:lyric-following -- --tracker lexical-baseline-v1 --measurement disabled
npm run benchmark:lyric-following -- --tracker evidence-matcher-v1 --measurement disabled
npm run benchmark:lyric-following -- --tracker adaptive-tracker-v1 --measurement disabled

# Capture an explicitly nondeterministic latency observation and enforce thresholds
npm run benchmark:lyric-following -- --tracker adaptive-tracker-v1 \
  --measurement runtime --thresholds thresholds.v2.json --out /tmp/vrs313-runtime
```

Reports are written as `reports/<tracker>.report.v2.json` and `.md`. A custom fixture can be supplied
with `--fixture`. Runtime mode requires an explicit `--out`, preventing runtime artifacts from being
written into checked-in `reports/`; normalized absolute, dot-segment, and detectable symlink aliases
inside that directory are rejected. Runtime files use `<tracker>.runtime-report.v2.*`. A
selected threshold file is always evaluated; tracker mismatch fails explicitly rather than silently
skipping a non-adaptive tracker.

## Tracker variants

- `lexical-baseline-v1` is the deliberately simple ordered lexical comparator.
- `evidence-matcher-v1` exercises the production lexical evidence matcher without its temporal FSM.
- `adaptive-tracker-v1` combines the matcher with the production adaptive tracker through a replay
  adapter. It is not the live coordinator and cannot mutate Preview or Live.

Runtime latency covers the complete replay adapter `ingestTranscript` call. It excludes capture,
VAD, ASR, IPC, renderer scheduling, and presentation output.

## Lifecycle and timeline

- A factory creates a distinct tracker for every case.
- Replay requires an accepted reset receipt at `tMs = 0` for the case document revision.
- Factory identity reuse and rejected/mismatched resets fail the run.
- Events use virtual time. At equal times, operators precede transcripts; original array order is
  retained within each kind. The last emitted equal-time prediction owns following duration.

## Fixture v2

`fixtures/synthetic-corpus.v2.json` must exactly equal
`stableStringify(buildSyntheticCorpus()) + '\n'`. Validation requires unique case IDs, finite
non-negative ordered event times, positive ordered non-overlapping labels, and one closed
`scenarioClass` per case:

`clean_vocals`, `asr_noise`, `repeat`, `skip`, `ad_lib`, `instrumental`, `manual_jump`,
`wrong_song`, `reacquisition`, and `normalization`.

Every TRACKING and REACQUIRING acceptable target requires a non-empty `lineId`. Ground-truth gaps
are unlabelled and excluded. Every nested fixture object is strict; unknown fields fail validation.

## Duration metrics

Predictions are piecewise constant over half-open labels `[startMs,endMs)`. Time before the first
prediction is uncovered.

- Tracking coverage is valid-position TRACKING duration divided by TRACKING duration.
- Occurrence/slide/line accuracy is correct duration divided by TRACKING duration.
- Abstention truth-positive means AD_LIB, INSTRUMENTAL, or UNCERTAIN. Predicted-positive means any
  non-TRACKING prediction, including REACQUIRING. TP/FP/FN use duration over truth-positive and
  TRACKING labels; REACQUIRING labels, gaps, and uncovered time are excluded and reported separately.
- Transitions start only at touching TRACKING labels with disjoint acceptable line sets. Recovery
  and transition successes require a correct TRACKING prediction at or before the target end.
  Missing success is a right-censored attempt with null latency.
- Calibration covers TRACKING plus truth-positive labels with a prediction. Correctness means a
  correct TRACKING line or correct abstention. Brier and ECE are duration weighted; ECE uses ten
  fixed bins `[0,.1)` through `[.9,1]`. Calibration coverage reports covered/eligible duration.
- Processing latency is an event-weighted observation, not deterministic replay evidence. The replay
  runner uses high-resolution timing around the complete transcript adapter call, including matcher
  local/global fallback and adapter state updates. Operator predictions carry `null` and do not
  create synthetic zero samples. Capture, ASR, IPC, UI, and renderer work remain excluded.
  `--measurement disabled` emits portable byte-stable reports with an explicit disabled observation;
  `--measurement runtime` retains every raw sample and derives count, total, mean, p50, and p95 for
  each case, scenario aggregate, and corpus aggregate. Non-finite/negative latency and confidence
  outside `[0,1]` fail scoring.

Undefined ratios and absent latency percentiles are `null`. Aggregates sum underlying durations and
counts, not per-case means. Reports retain per-class aggregates and independently select worst cases:
minimum for accuracy, coverage, precision, recall, success, and calibration coverage; maximum for
errors, latency, Brier, and ECE; lexical case ID breaks ties.

## Thresholds and evidence

`thresholds.v2.json` freezes report/metrics/semantics/tracker IDs, fixture-bound
`expectedCaseIdentities`, aggregate gates, and global plus per-class minimum populations:

- exact caseId/scenarioClass pairs from the synthetic fixture;
- case count;
- labelled, tracking, abstention, and calibration durations;
- transition and recovery attempt counts;
- processing-latency sample count.

Missing classes/metrics, null gated metrics, malformed files, version/semantics/tracker mismatch,
fixture-identity mismatch, and insufficient populations fail closed. Zero per-class minimums are
used only for inapplicable populations. Threshold evaluation strictly parses the complete report
before any comparison. Coordinated relabeling of case identity/class that remains internally
consistent still fails the fixture-bound identity gate.

`thresholds.v2.json` includes runtime latency floors/ceilings (`minProcessingLatencySamples`,
`maxProcessingLatencyP95Ms`). Those latency gates apply only when the report's observation mode is
`runtime`. Deterministic checked-in reports use `--measurement disabled` and still evaluate every
non-latency scored gate against the same file; regenerate them with
`--measurement disabled --thresholds thresholds.v2.json` after functional changes.

Chronology: the v2 schema and regression gates were fixed during VRS-313 implementation review, then
the final checked-in deterministic reports were regenerated against that file. This is a synthetic
regression baseline—not a claim that thresholds predated implementation work or field results.

Evidence designation is derived from provenance: `synthetic` becomes `synthetic-regression`;
`redacted` or `licensed` becomes `field-evaluation`. Neither designation is release calibration.
Each case retains ordered predictions and ground-truth intervals as primitive scoring evidence.
Report parsing reruns duration/event scoring from those primitives before accepting case values,
class/corpus aggregates, ordering, or worst-case claims.
This validates internal evidence consistency; it does not cryptographically authenticate who
produced the fixture, predictions, or report.

## V1 to v2 migration

- `fixtures/synthetic-corpus.json` became `fixtures/synthetic-corpus.v2.json`.
- `thresholds.json` became `thresholds.v2.json`; v1 threshold files are rejected.
- transient `results/report.*` became portable checked-in
  `reports/<tracker>.report.v2.*`.
- endpoint sampling and macro means became duration/count aggregation.
- runtime latency moved into an explicitly nondeterministic observation. Functional parity removes
  only fixture location and this observation; it never substitutes measured values with zeroes.

Custom fixtures must add `version: 2`, a closed `scenarioClass`, and non-empty line targets. Consumers
must handle nullable ratios and censored latency instead of interpreting absent populations as
perfect or instantaneous.

## Consented fixture procedure

Field recordings and raw transcripts must not be committed.

1. Obtain documented consent and store audio outside the repository.
2. Run the packaged capture → VAD → ASR → stabilization pipeline on target hardware.
3. Export stabilized snapshots and operator events without exposing tracker predictions to
   annotators.
4. Independently annotate states and canonical line IDs, then reconcile disagreements.
5. Record capture profile, model/policy versions, consent basis, annotation process, and fixture hash.
6. Redact only when timing and matching characteristics remain representative.
7. Mark provenance `redacted` or `licensed`, validate v2, and retain data in approved secure storage.
8. Write reports outside the repository and use either `--thresholds none` for exploration or an
   explicitly compatible frozen threshold file.

## Automation limits

The benchmark evaluates tracker suggestions only. It does not run the automation policy, slide-ID
mapping, suppression, rate limits, idempotency, or Preview/Live commands. Automation remains blocked
pending held-out field evidence, uncertainty bounds, packaged-target load tests, shadow operation,
operator override analysis, and staged canaries. A synthetic PASS is regression evidence only.

## Privacy and limitations

Do not commit service audio, raw transcripts, copyrighted lyrics, or identifying metadata without
authorization. The checked-in corpus is small CC0-style synthetic text; it does not represent ASR,
VAD, room acoustics, accents, target hardware load, operator behavior, or audience-visible error
rates. Field evaluation, held-out calibration, shadow operation, and canary policy remain separate
work.
