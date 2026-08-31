# Lyric-following replay benchmark

This directory contains the deterministic, offline replay benchmark introduced by VRS-164 and used
by VRS-165, VRS-166, and VRS-169. It measures how production lyric-matching and tracking code reacts
to timestamped transcript events and operator events.

It does **not** process audio, run VAD, run an ASR model, model a real service, or establish that
Auto-select/Auto-display are safe. The checked-in corpus is a small synthetic regression corpus.

Production schemas, replay logic, adapters, and metric calculations live in
`src/shared/lyricTracking/replay/`. This directory contains the CLI, fixtures, and release-threshold
configuration. Generated `results/` are gitignored. `electron-builder.yml` excludes this directory
from the packaged application.

## Critical validity warning

The current harness creates one tracker before iterating the corpus and reuses it across cases.
Every case starts its virtual clock at `tMs = 0`, but `AdaptiveLyricTracker` rejects commands older
than its prior `lastEventMs`. After the first case advances the clock, later reset commands can be
classified as out-of-order instead of resetting state.

Consequences:

- later cases may inherit prior state or produce missing/ignored predictions;
- cases with no scored tracking interval can fall through to default accuracy `1`;
- the published VRS-169 aggregate and threshold PASS are not valid release-calibration evidence;
- no capability may be unblocked from the historical report.

Before using this benchmark again, instantiate a fresh tracker/adapter for each case (or provide a
true reset that bypasses out-of-order filtering), assert that every expected interval is scored, and
rerun all tracker variants. The metric corrections described below are also required before
Auto-select/Auto-display calibration.

## What the benchmark evaluates

The benchmark evaluates this pipeline:

1. Build the canonical lyric document using `buildLyricsSlidesAndTracking`.
2. Merge timestamped stabilized-transcript events with operator events.
3. Replay them in virtual time; operator events win timestamp ties.
4. Pass each event through one of the production-facing tracker adapters.
5. Compare the latest prediction at each ground-truth interval's **end timestamp** with acceptable
   section/slide/line IDs.
6. Emit stable JSON and a Markdown summary.
7. Optionally evaluate the VRS-169 aggregate regression thresholds.

The benchmark isolates matcher/tracker behavior. It does not evaluate:

- microphone or mixer capture;
- Moonshine/Whisper recognition quality or latency;
- real VAD timing—the fixture inserts `silence_start`/`silence_end` directly;
- Electron IPC scheduling;
- renderer responsiveness or presentation command execution;
- operator reaction time, trust, correction rate, or audience-visible errors;
- long services, different accents, room acoustics, band bleed, or target hardware contention.

## Commands

Run the default synthetic corpus with the lexical baseline:

```bash
npm run benchmark:lyric-following
```

Run the production adaptive matcher/tracker and enforce `thresholds.json`:

```bash
npm run benchmark:lyric-following -- --tracker adaptive-tracker-v1
```

Run without threshold enforcement:

```bash
npm run benchmark:lyric-following -- --tracker adaptive-tracker-v1 --thresholds none
```

Use a custom fixture and output directory:

```bash
npm run benchmark:lyric-following -- \
  --fixture /absolute/path/to/fixture.json \
  --out /tmp/lyric-report \
  --tracker adaptive-tracker-v1
```

Validate the default fixture without running a tracker:

```bash
npm --prefix scripts/lyric-following-benchmark run benchmark:validate
```

Outputs:

- `results/report.json` — stable, sorted-key report for machine comparison;
- `results/report.md` — human-readable aggregate and per-case summary.

## Tracker variants

| Tracker ID            | Production code exercised                         | Purpose                                                    |
| --------------------- | ------------------------------------------------- | ---------------------------------------------------------- |
| `lexical-baseline-v1` | canonical lyric document + simple replay baseline | Deliberately simple VRS-164 comparator                     |
| `evidence-matcher-v1` | `createLexicalEvidenceMatcher`                    | Isolates VRS-165 content evidence without the temporal FSM |
| `adaptive-tracker-v1` | lexical evidence matcher + `AdaptiveLyricTracker` | VRS-166 production matcher/FSM combination                 |

The adaptive adapter first searches an eight-line local neighborhood, then performs a global search
when local evidence is absent/weak or the tracker is `IDLE`, `UNCERTAIN`, or `REACQUIRING`. The
adapter applies the same evidence objects and tracker commands used by production shared code, but
it is not the full main-process coordinator.

## Fixture format

The JSON schema is `LyricFollowingFixtureBundle` in
`src/shared/lyricTracking/replay/types.ts`. A bundle contains:

- `version`;
- provenance (`synthetic`, `redacted`, or `licensed`);
- one or more cases.

Each case contains:

- song ID, source lyrics, and optional update timestamp;
- timestamped `StabilizedTranscriptSnapshot` events;
- optional `manual_jump`, `anchor`, `silence_start`, and `silence_end` events;
- ground-truth intervals with an expected state and acceptable structural positions.

For `TRACKING` intervals, `acceptable` must contain one or more canonical occurrence, slide, or line
IDs. Non-tracking intervals may use an empty acceptable set. Event timestamps must be non-decreasing;
ground-truth end times must not precede start times.

### Virtual-time semantics

There are no sleeps. Events are sorted by `tMs`; operator events are processed before transcript
events when timestamps tie. Every prediction is retained. For interval accuracy, the scorer chooses
the latest prediction whose timestamp is less than or equal to the interval's end.

This makes runs deterministic and fast, but it also means the current accuracy numbers are
**endpoint-sampled**, not duration-weighted. A tracker can be wrong for most of an interval and still
score correct if it becomes correct by the end.

The intended per-case reset in step 3 is not currently reliable for the adaptive tracker because of
the tracker-reuse issue above.

## Checked-in synthetic corpus

`fixtures/synthetic-corpus.json` contains ten CC0-style synthetic cases:

The whole corpus contains only 19 transcript events, two operator events, and 18 labelled intervals
(12 `TRACKING`, six non-tracking). Those are regression-test sample counts, not a statistically
meaningful field evaluation.

| Case                | Intended behavior                                    |
| ------------------- | ---------------------------------------------------- |
| `clean-progression` | verse-to-chorus progression                          |
| `asr-substitutions` | one handcrafted word substitution                    |
| `repeated-chorus`   | repeated lyric content / occurrence ambiguity        |
| `skipped-verse`     | mid-song start on chorus text                        |
| `ad-lib`            | unrelated spontaneous phrase should leave tracking   |
| `instrumental`      | direct `silence_start` should produce `INSTRUMENTAL` |
| `manual-jump`       | explicit operator anchor followed by transcript      |
| `wrong-song`        | unrelated text should abstain                        |
| `global-reacquire`  | empty text followed by chorus text                   |
| `punctuation-case`  | normalization of case and punctuation                |

Important limitations:

- Most cases reuse the same short four-line synthetic song.
- Several cases contain only one transcript event and one labelled interval.
- “ASR substitutions” are manually authored text, not output from an ASR model.
- “Instrumental” injects silence directly; it contains no audio and does not evaluate VAD.
- There are no consented services, rehearsals, accents, microphones, room feeds, arrangements,
  tempo/key changes, long sessions, provisional churn, or ASR timing distributions.
- Repeated sections, manual jumps, and reacquisition have too few samples to estimate production
  error rates.

## Metric definitions as currently implemented

All formulas below describe `src/shared/lyricTracking/replay/intervalMetrics.ts` as it exists. They
also document known defects so historical reports are not over-interpreted.

### Section, slide, and line accuracy

For every `TRACKING` interval, inspect the endpoint prediction:

```text
accuracy(level) =
  number of TRACKING intervals whose endpoint prediction matches an acceptable ID
  / number of TRACKING intervals
```

“Section accuracy” currently compares `occurrenceId`; it is not a broad semantic section-label
metric. Aggregates are unweighted means of per-case ratios, so a one-interval case weighs the same as
a three-interval case.

### Tracking coverage

Current implementation sets `trackingCoverage` equal to line hits divided by tracking intervals.
Therefore it is effectively a duplicate of line accuracy, **not** true coverage. A corrected metric
should separately count time/intervals in which the tracker emits a usable `TRACKING` prediction,
regardless of whether that prediction is correct.

### Abstention rate

For `UNCERTAIN`/`INSTRUMENTAL`, abstention means predicting either state. For `AD_LIB`, it means
predicting `AD_LIB` or `UNCERTAIN`.

Known issue: if a case has no non-tracking interval, its per-case abstention rate defaults to `1`.
The aggregate macro-averages those values. Consequently the historical VRS-169 aggregate
`abstentionRate = 100%` does **not** mean that every required abstention was correctly handled, and it
must not be used as a release-quality claim.

### False matches

For each `TRACKING` interval, increment when the endpoint prediction is `TRACKING` but its line is
not acceptable. This counts interval-end errors, not every bad prediction and not error duration.

### False advances

When consecutive `TRACKING` intervals change their first acceptable line, search predictions in the
previous interval for a prediction that already matches the next interval. Count at most one early
advance per transition.

This is sensitive to fixture event density and uses only the first acceptable line to detect a
transition. The ten-case corpus is too small for a safety-rate estimate.

### Transition latency

For a labelled line transition, find the first later prediction that matches the new line and
subtract the interval start. Missing transitions contribute no latency sample.

Known issue: cases with no successful transition sample report `0 ms`; aggregate means include those
per-case zeroes. A zero can therefore mean “not measured” or “never recovered,” not instant success.

### Reacquisition time

For each `REACQUIRING` interval, find a correct `TRACKING` prediction within the interval and subtract
the interval start. Missing recoveries contribute no sample.

Known issue: no sample becomes a per-case mean of `0 ms`, so historical `meanReacquisitionMs = 0`
does not prove immediate recovery. Failed recovery needs a separate failure count and censored/timeout
latency.

### Processing and match latency

The adapters report matcher latency. The harness reports per-case mean and global p50/p95 over
prediction latency values. It does not include ASR, IPC, coordinator queueing, renderer, or
presentation latency. Very small synthetic documents also understate production matching costs.

### Confidence calibration

For each scored interval:

```text
expectedCorrect =
  1 for every TRACKING interval
  1 for a non-tracking interval only when the prediction abstained
  0 otherwise

calibration = 1 - mean(abs(predictedConfidence - expectedCorrect))
```

This is not standard expected calibration error/Brier score and, for `TRACKING`, compares confidence
to `1` even if the position is wrong. It can therefore reward high confidence on an incorrect line.
The historical 99.3% value is not evidence of well-calibrated correctness.

## VRS-169 thresholds and historical result

`thresholds.json` was created as a synthetic regression floor:

| Metric                 | Threshold    |
| ---------------------- | ------------ |
| False advances         | `<= 0`       |
| Abstention rate        | `>= 0.50`    |
| Line accuracy          | `>= 0.25`    |
| Slide accuracy         | `>= 0.70`    |
| Confidence calibration | `>= 0.40`    |
| Match p95              | `<= 25 ms`   |
| Mean reacquisition     | `<= 5000 ms` |

The adaptive tracker report recorded:

- section accuracy 66.7%;
- slide accuracy 96.7%;
- line accuracy 63.3%;
- five false matches;
- zero false advances;
- reported abstention 100%;
- reported reacquisition 0 ms;
- reported confidence calibration 99.3%;
- match p95 around 1 ms.

Interpretation: the run passed a **checked-in synthetic regression floor** suitable for keeping
Suggestions Only available only in the sense that Suggestions remains manually confirmed; the
numeric report is invalidated by tracker reuse and must be rerun after correction. It did not
validate Auto-select or Auto-display. The weak cases included
`clean-progression` (33.3% line accuracy), `repeated-chorus` (0%), `manual-jump` (0%), and
`global-reacquire` (0%).

The threshold file does not encode per-case gates, minimum sample sizes, error-rate confidence
intervals, successful-recovery counts, or audience-visible cost. It should not be relaxed to enable
automation.

## Unit and component test suites around the benchmark

These tests validate contracts and deterministic behavior; they are not field-quality evaluation:

| Test file                                            | What it proves                                                                 |
| ---------------------------------------------------- | ------------------------------------------------------------------------------ |
| `tests/unit/shared/lyricFollowingReplay.test.ts`     | virtual replay, stable JSON, fixture validation, case IDs, timestamp ties      |
| `tests/unit/shared/lyricEvidenceMatcher.test.ts`     | lexical/ordered-token evidence, bounds, repeated occurrences, cache behavior   |
| `tests/unit/shared/adaptiveLyricTracker.test.ts`     | FSM transitions, dwell/hysteresis, anchors, repeats, bounded history           |
| `tests/unit/shared/lyricTrackingCoordinator.test.ts` | one live-song lifecycle, queues, factual events, re-anchor, interpreted events |
| `tests/unit/shared/lyricDiagnostics.test.ts`         | redaction, bounded traces, correlation, regression evaluator                   |
| `tests/unit/live/lyricFollowViewModel.test.ts`       | suggestion view-model states                                                   |
| `tests/unit/workspace/lyricFollowPanel.test.tsx`     | manual Cue/Re-anchor and no automatic Preview/Live mutation                    |
| `tests/unit/liveSuggestions/automation.test.ts`      | fail-closed VRS-171 capability policy                                          |

They answer “does the implementation obey its contracts?” They do not answer “how often will this
be correct in a real service?”

## How to author local consented fixtures

Field recordings and raw transcripts must not be committed.

1. Capture consented rehearsal/service audio on each target hardware/input profile.
2. Run the actual packaged capture → VAD → ASR → stabilization pipeline and retain timestamped
   snapshots.
3. Independently annotate section occurrence, slide, line, non-tracking state, and operator actions.
   Annotators should not see tracker predictions.
4. Resolve disagreements and record inter-annotator agreement.
5. Convert only the timestamped stabilized events and labels into
   `LyricFollowingFixtureBundle`; keep private material outside Git.
6. Run with an external output directory:

```bash
npm run benchmark:lyric-following -- \
  --fixture /secure/consented/service-01.json \
  --out /tmp/lyric-report-service-01 \
  --tracker adaptive-tracker-v1 \
  --thresholds none
```

7. Aggregate results with a separate analysis that preserves case class, hardware, and service as
   strata. Do not average weak classes away.

## Required methodology before unblocking automation

The existing harness needs a version 2 before it can gate Auto-select or Auto-display:

1. **Fix lifecycle isolation:** create a fresh tracker per case; assert resets are accepted and all
   ground-truth intervals receive a score; add JSON-fixture/in-memory-corpus parity checks.
2. **Fix metrics:** duration/event-weighted accuracy; real coverage; separate abstention precision and
   recall; recovery success rate; timeout/censored recovery latency; standard Brier/ECE calibration
   based on actual correctness.
3. **Add decision-level simulation:** run the exact VRS-171 policy, slide-ID mapping, suppression,
   idempotency, and rate limits—not only tracker predictions.
4. **Separate Preview and Live costs:** Auto-select may tolerate more reversible errors than
   Auto-display; each needs its own threshold file.
5. **Use held-out data:** tune on training/development services; freeze policy; report once on a
   service-level held-out test set.
6. **Collect real pipeline data:** different vocalists, accents, room/mixer feeds, song structures,
   repeats, skips, key/tempo changes, ad libs, instrumentals, mid-song starts, wrong-song speech,
   manual navigation, ASR revision churn, and service-length sessions.
7. **Report uncertainty:** sample counts and confidence intervals, plus per-service and worst-class
   results.
8. **Test packaged targets:** Windows/macOS/Linux target hardware under simultaneous ASR, display,
   recording, and output load.
9. **Run shadow mode first:** produce decisions without mutating Preview/Live; compare decisions with
   operator actions and collect correction/near-miss rates.
10. **Canary Auto-select:** enable for opt-in rehearsals; manual action immediately suppresses
    automation; record every attempted and accepted cue.
11. **Only then consider Auto-display:** require a materially stricter audience-visible error bound,
    independent field evidence, and rollback/kill-switch behavior.

Suggested release criteria must be agreed before viewing held-out results. At minimum, require zero
wrong-song/uncertain/instrumental automatic actions, zero early Live advances in the held-out set,
bounded reacquisition failure rate, minimum dwell, per-class floors, and enough exposure to place a
useful upper confidence bound on the error rate.

For example, observing zero audience-visible errors in only ten transitions is weak evidence. Even
zero errors in approximately 300 independent opportunities only gives a rough 95% upper bound near
1% (“rule of three”), before accounting for correlated events within a service.

## Privacy and provenance

- Checked-in fixture text is synthetic and marked CC0-style.
- Never commit service audio, raw transcripts, copyrighted lyrics, or identifying metadata without
  explicit authorization.
- Keep a manifest with consent basis, capture profile, ASR/model version, policy version, annotator
  process, and fixture hash.
- A redacted fixture must preserve timing/error characteristics; replacing all content with generic
  text can invalidate matching behavior.
