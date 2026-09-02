## Design Review

**Date:** 2026-09-02  
**Verdict:** Proceed

### Blast radius

| Area      | Files                                                                                                                            |
| --------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Scheduler | `src/main/transcription/mlSerialize.ts` → priority queue                                                                         |
| Callers   | `moonshineTransformersEngine.ts`, `transcriptionHost.ts`, `modelManager.ts`, `indexBuildDriver.ts`, structured-gen host/governor |
| Gates     | `scripts/live-ml-contention/thresholds.v1.json`                                                                                  |
| Tests     | `mlSerialize.test.ts`, host lock regression                                                                                      |

### Interface proposal

- `scheduleMl({ class, supersedeKey?, signal? }, fn)` with mutual exclusion
- Priorities: ASR > model-lifecycle > structured-gen > embedding
- ASR enqueue cancels queued embeddings; matching `supersedeKey` cancels older queued embeds
- Bounded embed queue; ASR never overflow-dropped
- `withMlLock(fn, options?)` compatibility wrapper
- Diagnostics: depth, wait/run, cancel reason, active job

### Test plan

Priority ordering, stale cancel, overflow, failure release, gate schema, host still blocks embeds during ASR hold.

## Implementation Review — iteration 1

**Date:** 2026-09-02  
**Verdict:** CHANGES_REQUIRED

Gaps: diagnostics lacked `profile`; live path omitted `supersedeKey`; packaged `onGateFail` was JSON-only;
priorities duplicated vs thresholds; missing abort / synthetic budget / structured-gen priority tests.

## Implementation Review — iteration 2 fixes

- Diagnostics include `profile.policyVersion` + `hardwareClass`.
- Shared runtime thresholds JSON + `mlContentionGates` (fail-closed enrichment until packaged pass).
- Live retrieval passes `supersedeKey: 'live-semantic'` into `embedWithActive`.
- Scripts freeze file kept in sync with shared copy via unit assertion.
- Tests: abort, structured-gen vs embed priority, synthetic CI budgets, enrichment gate, live supersedeKey.

## Implementation Review — final

**Date:** 2026-09-02  
**Verdict:** PASS (quality gates; splice + review-gap fixes landed)

## Completion summary

Replaced the FIFO ML lock with a priority scheduler (`scheduleMl`) that cancels stale queued embeddings,
bounds the embed queue, and exposes wait/run/cancel diagnostics with a policy profile.

**Scheduler:** ASR > model-lifecycle > structured-gen > embedding; running jobs are not preempted.

**Callers:** Moonshine ASR, transcription host, structured-gen host/governor, `embedWithActive`, index build.

**Fail-closed:** Packaged contention gate starts failed; semantic enrichment stays unavailable until evidence records a pass.

**Gates:** `scripts/live-ml-contention/thresholds.v1.json` (+ shared runtime copy) freeze hardware-class budgets with `onGateFail: disable_semantic_enrichment`.

**Tests:** Priority, supersede splice regression, overflow, abort, synthetic CI budgets, live supersedeKey wiring.
