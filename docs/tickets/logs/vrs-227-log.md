# VRS-227 Log — Verify Service Understanding accuracy, privacy, and recovery

## Design Review

**Date:** 2026-09-03  
**Verdict:** Proceed — ONE PASS (no slices)

### Blast radius

| Area              | Files / modules                                                                                                                               |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Gate policy       | `scripts/service-understanding-benchmark/capability-policy.v1.json`, `thresholds.v1.json`, `evaluateGates.ts`                                 |
| Harness CLI       | Extend `scripts/service-understanding-benchmark/src/cli.ts` + package scripts                                                                 |
| App fail-closed   | Shared capability defaults consumed by hosts / Review when a capability is BLOCKED; keep `liveProvisionalEnabled=false` unless gate says PASS |
| Tests             | Gate evaluator unit tests; fail-closed + live provisional locks; retention/derived purge already covered                                      |
| Docs / procedures | Evaluation procedure + per-capability decision table in this log; local corpus consent protocol under `scripts/.../local/`                    |

### Duplication check

- Mirror `scripts/live-scripture-benchmark/capability-policy.v1.json` pattern (synthetic-regression vs field calibration designations).
- Reuse VRS-219 offline harness corpus/metrics — do not invent a second benchmark.
- Do not fake packaged OS / 2-hour / consented-field results in CI; record them as procedural gates with explicit BLOCKED/DEFER where not run.

### Interface proposal

- Capabilities: `phase`, `timeline`, `planAlignment`, `topics`, `facts`, `notes`, `liveProvisional`, `review`
- Each: `decision` PASS | BLOCKED | DEFER, `evidenceDesignation`, corpus/config/model/runtime pins, thresholds, known limitations
- `evaluateServiceUnderstandingGates(report, policy) → GateEvaluationResult` — non-zero exit when a claimed-shippable capability is BLOCKED
- `liveProvisional` remains BLOCKED + hosts stay `false` unless independent live gate PASSes (not in this pass without evidence)
- Fail-closed helper: when interpreted/synthesized capability BLOCKED, factual transcript/event review remains usable (asserted in tests)

### Edge cases

- Missing report metrics → DEFER/BLOCKED not silent PASS
- Synthetic corpus only → `evidenceDesignation: synthetic-regression-only`; field PASS requires consented corpus procedure
- Cancel / purge / citation already unit-tested — gate script must reference those invariants

### Test plan

- Unit: evaluateGates against fixture reports (PASS/BLOCKED/DEFER)
- Unit: liveProvisional remains false; fail-closed factual review usable
- `npm run benchmark:service-understanding -- --validate-only` + gate evaluate on synthetic
- typecheck / lint / npm test

### Scope cuts (intentional)

- No fabricated Win/macOS/Linux packaged PASS without running them — document procedure + mark DEFER/BLOCKED with safe defaults
- No 2-hour live soak in CI
- No enabling live provisional topics
- No archive epic work (VRS-271+)

## Progress

- Design review recorded; ticket → In progress; implementation in one pass.
- Shipped capability policy + thresholds + `evaluateServiceUnderstandingGates` + CLI `--evaluate-gates` /
  `benchmark:service-understanding:gates`.
- Forced `liveProvisional` BLOCKED; hosts keep `liveProvisionalEnabled = false as const`.
- Fail-closed: factual Review remains usable when interpreted/synthesized capabilities are BLOCKED (unit + gate assert).
- EVALUATION.md documents consented corpus, hardware matrix, packaged OS, cancel/crash/low-disk, 2h concurrent as DEFER.
- Quality gates: `typecheck` / `lint` (0 warnings) / `npm test` (2236 passed) / fixture validate / gate evaluate exit 0.
- Ticket → In review (procedural ACs for packaged OS / soak / full fault matrix remain unchecked / DEFER).

## Per-capability decision table (2026-09-03)

**Pins**

| Pin                  | Value                                                                 |
| -------------------- | --------------------------------------------------------------------- |
| Corpus               | `fixtures/synthetic-corpus.v1.json` (version 1, VRS-219 synthetic)    |
| Policy               | `capability-policy.v1.json` `policyVersion=v1`                        |
| Thresholds           | `thresholds.v1.json` `thresholdsVersion=v1`                           |
| Recognizer           | `heuristic-baseline-v1`                                               |
| Semantics            | `service-understanding-phase-v1`                                      |
| Runtime              | `nodejs-tsx-offline`                                                  |
| Evidence designation | `synthetic-regression-only`                                           |
| Gate command         | `npm run benchmark:service-understanding:gates` → `exitNonZero=false` |

**Capabilities**

| Capability      | Decision | Evidence designation      | Notes                                                                                                                           |
| --------------- | -------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| phase           | PASS     | synthetic-regression-only | microF1≈0.998 / macroF1≈0.997 meet floors                                                                                       |
| timeline        | DEFER    | synthetic-regression-only | No harness aggregate; advisory unit-tested (VRS-221)                                                                            |
| planAlignment   | DEFER    | synthetic-regression-only | No harness aggregate; advisory unit-tested (VRS-222)                                                                            |
| topics          | BLOCKED  | synthetic-regression-only | boundaryF1=0 / labelAccuracy=0 below floors; advisory unvalidated                                                               |
| facts           | PASS     | synthetic-regression-only | extraction P/R = 1.0                                                                                                            |
| notes           | PASS     | synthetic-regression-only | citationCoverage=0.5 / unsupportedClaimRate=0.5 within regression floors; `validateNoteDocument` still rejects missing evidence |
| liveProvisional | BLOCKED  | synthetic-regression-only | Forced; hosts `liveProvisionalEnabled=false`                                                                                    |
| review          | PASS     | synthetic-regression-only | Fail-closed factual transcript/event path usable                                                                                |

**Procedural (honest DEFER — not run in this pass)**

| Gate                                            | Decision                                                  |
| ----------------------------------------------- | --------------------------------------------------------- |
| consentedLocalCorpus                            | DEFER                                                     |
| hardwareMatrix                                  | DEFER                                                     |
| packagedWindows / packagedMacOS / packagedLinux | DEFER                                                     |
| cancelCrashLowDiskInterrupt                     | DEFER (unit cancel/purge exists; packaged matrix not run) |
| twoHourConcurrentLive                           | DEFER                                                     |

## How to run gates

```bash
npm run benchmark:service-understanding -- --validate-only
npm run benchmark:service-understanding:gates
```

## Completion summary

Merged via [PR #183](https://github.com/aoaye/versai-electron/pull/183) (`16ec187`). Shipped versioned capability policy/thresholds, `evaluateServiceUnderstandingGates`, CLI gate runner, liveProvisional hard-BLOCKED with host/`false as const` locks, fail-closed factual Review policy, and honest DEFER for packaged/soak/consented-corpus procedures. Bugbot and security review PASS. Epic 38 critical path closed.

## Implementation review (iteration 1)

**Bugbot** — PASS (no findings).

**Security review** — PASS (no medium+ findings). `liveProvisionalEnabled` remains `false as const` with IPC startup guards; offline evaluator force-blocks live provisional; evaluation reports redact transcript text by default; no Live/Preview mutation path.
