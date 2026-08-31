# Evaluation and development scripts

Scripts in this directory are development/evaluation tools; they are excluded from the packaged
application where configured. A passing script means only what that script's methodology documents.
It is not automatically a production release decision.

## Epic 31: adaptive lyric following

- [`lyric-following-benchmark/README.md`](./lyric-following-benchmark/README.md) — implemented
  deterministic transcript/event replay harness, exact metric formulas, VRS-164/VRS-169 results,
  known scorer defects, unit-test coverage, and the field methodology required to unblock
  Auto-select/Auto-display.
- [`musical-section-benchmark/README.md`](./musical-section-benchmark/README.md) — external runtime
  survey and proposed audio/hardware benchmark. No runner exists yet; VRS-170 retained VAD-only
  behavior because no musical provider had been measured.

## Other evaluation tools

- [`retrieval-benchmark/README.md`](./retrieval-benchmark/README.md) — retrieval evaluation.
- [`transcribe-spike/README.md`](./transcribe-spike/README.md) — ASR/transcription experiments.

When adding a benchmark, its README must state:

1. the product claim being evaluated;
2. the exact data/provenance and sample counts;
3. train/development/test separation;
4. event ordering and clock semantics;
5. metric formulas and missing-sample behavior;
6. aggregation/weighting;
7. thresholds selected before held-out evaluation;
8. target hardware/platform/runtime;
9. privacy and licensing constraints;
10. limitations and claims the benchmark cannot support.
