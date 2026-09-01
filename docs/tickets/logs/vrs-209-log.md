# VRS-209 — Select the local structured-generation model and runtime

**Ticket:** VRS-209  
**Epic:** 37 — AI-Assisted Authoring & Local Structured Generation  
**Status:** In progress  
**Updated:** 2026-09-01

---

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — spike-only benchmark; stable contracts exported to shared module for VRS-210.

### Blast radius

| Area             | Paths                                                                                                      |
| ---------------- | ---------------------------------------------------------------------------------------------------------- |
| Shared contracts | `src/shared/structuredGeneration/**`, `src/ai/index.ts` (type re-exports only)                             |
| Spike            | `scripts/structured-generation-spike/**`                                                                   |
| Tests            | `tests/unit/shared/structuredGeneration.test.ts`, `tests/unit/structured-generation-spike/harness.test.ts` |
| Config           | `package.json`, `eslint.config.mjs`, `electron-builder.yml`                                                |

### Duplication check

Follows `scripts/transcribe-spike` pattern. Validators live in shared module once; spike imports them. No production inference host (VRS-210).

### Edge cases

Adversarial fixtures (duplicate/missing spans, invalid taxonomy, out-of-order groups). Real ONNX/GGUF runtimes skip gracefully when models absent.

### Test plan

Unit tests for all four task validators; harness tests with fake runtime; manual spike for real model measurement.

---

## Implementation Review (iteration 1)

**Date:** 2026-09-01  
**Verdict:** PASS (pending CI)

**Evidence:** typecheck, lint, npm test (1866 passed).

**Bugbot iteration 1:** Lyric validator deduplication allowed cross-section span reuse — fixed to assign spans in proposal order with global exactly-once enforcement; added cross-section duplicate test.

---

## Completion Summary

VRS-209 establishes the structured-generation evaluation gate for Epic 37.

**Shared contracts (`src/shared/structuredGeneration/`):** Four epic tasks with deterministic validators — lyric formatting (content conservation), slide grouping, anomaly classification, taxonomy suggestion. Source-span hashing and coverage helpers. Task registry for VRS-210.

**Manifests for VRS-210:** `model-candidates.v1.json`, `thresholds.v1.json`, `decision-manifest.v1.json` (provisional tier selection: Qwen3-0.6B minimum, Qwen3-1.7B balanced, deterministic fallback for lyric formatting).

**Spike (`scripts/structured-generation-spike/`):** Covering matrix, licence-safe fixtures, fake/deterministic runtime adapters, CLI harness recording schema-valid rate, task-valid rate, latency, memory, cancellation (simulated). Real Transformers.js/llama.cpp adapters deferred to manual runs (`npm run spike:structured-generation`).

**Production boundary:** `src/ai/index.ts` re-exports task registry types only; no model SDK in production paths.

**Manual follow-up:** Run spike on target hardware with real Qwen3 GGUF/ONNX artifacts; update `decision-manifest.v1.json` from `results/` measurements.
