## Design Review

**Date:** 2026-09-02  
**Verdict:** Proceed (scheduler provenance + sliding-window merge for LA-2; benchmark gates artifact)

### Blast radius

| Area    | Files                                                                                                               |
| ------- | ------------------------------------------------------------------------------------------------------------------- |
| Shared  | `transcription.ts`, `liveAsrProfiles.ts`                                                                            |
| Main    | `decodeScheduler.ts`, `slidingWindowMerger.ts`, `transcriptStabilizer.ts`, `transcriptionHost.ts`                   |
| Scripts | `scripts/live-transcription-benchmark/profile-gates.v1.json`                                                        |
| Tests   | `decodeScheduler.test.ts`, `transcriptStabilizer.test.ts`, `slidingWindowMerger.test.ts`, `liveAsrProfiles.test.ts` |

### Interface proposal

- Versioned `LiveAsrProfile` IDs separating model, window, hop, hypothesis contract, consumer tier
- `TranscriptionHypothesis` carries `profileId`, `windowStartMs`, `windowEndMs`, `hypothesisContract`
- `SlidingWindowHypothesisNormalizer` chains suffix-prefix merges before LocalAgreement-2
- Scheduler emits window timing; cumulative contract skips hop buffer discard
- `profile-gates.v1.json` freezes CI/benchmark thresholds (Tiny/Base × window factorial)

### Test plan

Shifting overlapping window sequences; monotonic LA-2 commits; profile resolution; gate manifest parse.

## Implementation review

**Date:** 2026-09-02  
**Verdict:** PASS (quality gates)

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 1926 passed

## Completion summary

Aligned English live ASR scheduling with LocalAgreement-2 via versioned profiles, hypothesis provenance, and sliding-window text merge before stabilization.

**Shared:** `liveAsrProfiles.ts` — profile IDs for unified/Tiny/Base/two-tier arms; extended `TranscriptionConfig` / `TranscriptionHypothesis` / `TranscriptionStatus`.

**Main:** `decodeScheduler.ts` emits `windowStartMs`/`windowEndMs`/profile metadata; `slidingWindowMerger.ts` chains suffix-prefix merges; `TranscriptStabilizer` normalizes sliding-window hypotheses before LA-2.

**Benchmark:** `scripts/live-transcription-benchmark/profile-gates.v1.json` freezes factorial PASS thresholds.

**Default unchanged:** 2000 ms Moonshine Base unified profile remains production default until held-out benchmark evidence selects otherwise.
