# VRS-275 Log — Benchmark post-service speaker diarization profiles

## Design Review

**Date:** 2026-09-04  
**Verdict:** Proceed — ONE PASS (no slices)  
**Basis:** Explore design brief ([Explore VRS-275 design brief](068261bb-c4f7-4845-b186-4893d4ed2141))

### Blast radius

| Area                   | Path                                                                                                                | Action |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------- | ------ |
| Shared profile + gates | `src/shared/speakerDiarization/{diarizationProfile.ts,diarizationGates/*,index.ts}`                                 | Add    |
| Offline harness        | `scripts/diarization-benchmark/` (CLI, corpus, adapters, scoring, privacy leakGuard, policy/thresholds, EVALUATION) | Add    |
| npm / packaging        | Root `package.json` scripts; `electron-builder.yml` exclude; `.gitignore`                                           | Touch  |
| Tests                  | `tests/unit/speakerDiarization/{diarizationAdapters,diarizationGates,diarizationProfile}.test.ts`                   | Add    |
| Docs                   | Ticket + this log + `vrs-master`                                                                                    | Touch  |

No `src/main` / renderer / preload / IPC — integration is VRS-276. No Epic-45 aggregator yet — that is VRS-282.

### Duplication check

- Mirror VRS-268 harness + gate shape (`scripts/archive-retrieval-benchmark/`, `archiveRetrievalProfile.ts`, `archiveRetrievalGates/`).
- Reuse `energyVad` / recording / transcript contracts as read-only types; do not invent a second recording schema.
- Do not download VoxConverse/AMI/DIHARD in CI — synthetic procedural corpus only; consented soak is gitignored + procedural DEFER.
- Real model lane stays `UNAVAILABLE` / BLOCKED (sqlite-vec analogue); no fabricated PASS.

### Interface proposal

Profiles: `manual_baseline` | `energy_vad_heuristic` | `agglomerative_local_stub` | `real_model_shipped`.

- `SELECTED_DIARIZATION_PROFILE` — post-service only; `manualAssignmentFallback: 'manual_baseline'`; `liveDiarization.allowed: false`.
- `evaluateDiarizationGates({ report, policy, thresholds })` — PASS/BLOCKED/DEFER + privacy + live-disabled invariants.
- Adapters behind `DiarizationAdapter`; harness reports DER, confusion, overlap, unknown/abstention, alignment, latency, RAM, disk, package size, per-dimension breakdowns.
- npm: `benchmark:diarization`, `benchmark:diarization:gates`.

### Edge cases

Empty/single-speaker/overlap/music/silence/multi-lang/multi-channel/discontinuities/corrupt input/cancel/privacy leak/live surface claim. No-pass → manual assignment, not lowered thresholds.

### Test plan

Unit adapters + gates + profile invariants; fixture byte parity; leakGuard; typecheck/lint/npm test; gates CLI exit 0.

### Scope cuts

- No production integration (VRS-276).
- No recognition/names (VRS-277+).
- No real-model packaging soak (BLOCKED until a dedicated ticket).
- No fabricated packaged OS PASS.
