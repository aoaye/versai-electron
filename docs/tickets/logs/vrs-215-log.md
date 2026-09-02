## Design Review

**Date:** 2026-09-02  
**Verdict:** Proceed (CI-safe consolidation; defer full hardware matrix)

### Blast radius

| Area                | Files                                                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Shared verification | `verification/contentConservation.ts`, `verification/evaluateCapabilityGates.ts`, `verification/index.ts`, `structuredGeneration/index.ts` |
| Spike               | `scripts/structured-generation-spike/src/cli.ts`, `fixtures/tasks/*.json`                                                                  |
| Tests               | `contentConservation.test.ts`, `provenancePrivacy.test.ts`, `harness.test.ts`, `engine.test.ts`                                            |
| Scripts             | `package.json` (`verify:structured-generation`)                                                                                            |

### Interface proposal

- `lyricProposalConservesSource` + apply-path helpers shared across VRS-211/212 apply modules
- `evaluateCapabilityGates` reads checked-in `thresholds.v1.json` + `decision-manifest.v1.json` → PASS/DEFER/BLOCKED rows
- Spike CLI `--gate` emits `capability-gate-table-*.json` + `verification-report-*.json`; non-zero exit on BLOCKED/conservation failure
- Rejected/comparator models and unmeasured real runtimes → DEFER (not BLOCKED) so CI fake matrix passes while remaining honest

### Edge cases

- Duplicate span IDs with identical text (repeat chorus)
- CRLF and complex-script atoms
- Fixture run IDs suffixed with `:expected` in harness output
- Deterministic parser approved only for lyric-formatting → other tasks return MODEL_NOT_ACTIVE

### Test plan

Unit: conservation on spike fixtures + apply paths; provenance store serialization; gate evaluator on fake matrix; engine MODEL_NOT_ACTIVE. Integration: `npm run verify:structured-generation`.

## Implementation review

**Date:** 2026-09-02  
**Verdict:** PASS (quality gates)

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 288 suites passed (1909 tests)
- `npm run verify:structured-generation` — overall PASS (6 PASS / 6 DEFER / 0 BLOCKED)

**Bugbot iteration 1:** Fixed deterministic-parser gate to match manifest fallback tasks only; apply conservation now compares persisted structure text; empty metrics fail gate.

## Completion summary

Consolidated Epic 37 authoring verification into shared modules, spike gate CLI, and CI script.

**Shared:** `verification/contentConservation.ts` (proposal + apply-path conservation), `verification/evaluateCapabilityGates.ts` (PASS/DEFER/BLOCKED from thresholds + decision manifest).

**Spike:** `--gate` flag writes capability table + verification report; three new lyric fixtures (Unicode, CRLF, repeat chorus).

**Tests:** conservation suite, provenance privacy, gate evaluator, engine MODEL_NOT_ACTIVE.

**Script:** `npm run verify:structured-generation` runs fake matrix with gate (non-zero on BLOCKED).

**Deferred:** full hardware matrix, operator review set, real ONNX/GGUF manual spikes (VRS-160 dependency still in progress).
