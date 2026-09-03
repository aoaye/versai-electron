# Service Understanding evaluation procedure (VRS-227)

This document is the **procedural** gate checklist. CI automates synthetic regression only.
Do **not** invent packaged OS PASS numbers or two-hour soak results.

## Pins (synthetic regression)

| Pin                  | Value                                                    |
| -------------------- | -------------------------------------------------------- |
| Corpus               | `fixtures/synthetic-corpus.v1.json` (VRS-219, version 1) |
| Policy               | `capability-policy.v1.json` (`policyVersion: v1`)        |
| Thresholds           | `thresholds.v1.json` (`thresholdsVersion: v1`)           |
| Default recognizer   | `heuristic-baseline-v1`                                  |
| Semantics            | `service-understanding-phase-v1`                         |
| Runtime              | `nodejs-tsx-offline`                                     |
| Evidence designation | `synthetic-regression-only`                              |

## Commands

```bash
# Fixture schema + byte parity
npm run benchmark:service-understanding -- --validate-only

# Synthetic harness + capability gate evaluation (non-zero on required failure)
npm run benchmark:service-understanding:gates

# Or explicitly:
npm run benchmark:service-understanding -- --evaluate-gates --measurement disabled

# Evaluate an existing report
npm run benchmark:service-understanding -- \
  --evaluate-gates \
  --report /path/to/heuristic-baseline-v1.report.v1.json \
  --out /tmp/su-gates
```

## Capability decisions (automated)

| Capability        | Synthetic default                     | Notes                                                                                |
| ----------------- | ------------------------------------- | ------------------------------------------------------------------------------------ |
| `phase`           | PASS / BLOCKED from F1 floors         | Required synthetic regression                                                        |
| `timeline`        | DEFER                                 | No harness aggregate yet                                                             |
| `planAlignment`   | DEFER                                 | No harness aggregate yet                                                             |
| `topics`          | BLOCKED when F1 below floors          | Advisory may remain unvalidated                                                      |
| `facts`           | PASS / BLOCKED from extraction floors | Required synthetic regression                                                        |
| `notes`           | PASS / BLOCKED from citation floors   | Required synthetic regression; `validateNoteDocument` still rejects missing evidence |
| `liveProvisional` | **BLOCKED** (forced)                  | Hosts: `liveProvisionalEnabled = false as const`                                     |
| `review`          | PASS when fail-closed holds           | Factual transcript/event path stays usable                                           |

## Procedural gates (DEFER until run)

Record results in `docs/tickets/logs/vrs-227-log.md` with exact versions. Until then, policy marks these **DEFER** with safe defaults (do not advertise platform/field PASS).

### 1. Consented local corpus

1. Place private fixtures under `scripts/service-understanding-benchmark/local/` (gitignored).
2. Provenance must be `local_consented` with a non-empty `consent` field.
3. Run:

```bash
npm run benchmark:service-understanding -- \
  --fixture scripts/service-understanding-benchmark/local/<corpus>.json \
  --allow-local-consented \
  --evaluate-gates \
  --out /tmp/su-local-gates
```

4. Do not commit transcripts or gate reports that include private text.

### 2. Hardware matrix (low / mid / high)

On each class, run `--measurement runtime --out <scratch>` and record peak RSS, CPU, and processing latency. Keep heavy analysis post-service / lowest priority unless a live capability independently PASSes.

### 3. Packaged Windows / macOS / Linux

For every **advertised** capability, run the packaged app checklist:

- Open Service Review after a completed run
- Confirm factual transcript/events remain readable
- Confirm retention delete removes transcript + derived analysis
- Confirm cancel during regenerate fails safely
- Confirm live provisional topics never appear

Until executed, leave `packagedWindows` / `packagedMacOS` / `packagedLinux` as **DEFER**.

### 4. Cancel / crash / low-disk / interrupt

| Scenario                                  | Expected                                                   |
| ----------------------------------------- | ---------------------------------------------------------- |
| Cancel in-flight regenerate               | Prior accepted versions preserved                          |
| Host crash mid-analysis                   | Restart leaves DB consistent; no Live mutation             |
| Corrupt model / missing vectors           | Advisory path fails safely; Review factual still usable    |
| Low disk                                  | Write failures surface; no silent corruption               |
| Interrupted service (`endRun` mid-stream) | Partial analysis OK; factual events retained per retention |

Unit coverage exists for cancel/purge paths; **packaged** matrix remains DEFER.

### 5. Two-hour concurrent live

Run ≥2h with concurrent ASR + embedding + output rendering. Heavy analysis must yield/pause without violating ASR/output budgets. **Not runnable in CI** — mark `twoHourConcurrentLive` DEFER until measured.

## Fail-closed rule

When any interpreted/synthesized capability is **BLOCKED**, factual service-event / transcript Review remains usable. Review must not be gated off by capability failure (`failClosed.factualReviewGatedOffByCapabilityFailure: false`).

## Live provisional

- Policy: `liveProvisional.decision = BLOCKED`, `approvedLiveProvisional = false`
- Hosts (`topicDetectionHost`, `serviceFactsHost`, `serviceNotesHost`): `liveProvisionalEnabled = false as const`
- IPC registration throws if the const is ever flipped true without an independent live PASS
