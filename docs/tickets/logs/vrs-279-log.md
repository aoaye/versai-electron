# VRS-279 Log — Benchmark opt-in speaker recognition profiles

## Design Review

**Date:** 2026-09-05  
**Verdict:** Proceed — ONE PASS (MVP mirrors VRS-275; recognition capability BLOCKED)  
**Basis:** Explore design brief ([Explore VRS-279 blast radius](42960771-9ad4-4acb-a7a1-886cf7c56e1b))

### Blast radius

| Area            | Path                                                                                                               | Action |
| --------------- | ------------------------------------------------------------------------------------------------------------------ | ------ |
| Shared freeze   | `src/shared/speakerRecognition/recognitionProfile.ts`                                                              | Add    |
| Gates           | `src/shared/speakerRecognition/recognitionGates/{types,evaluateGates,index}.ts`                                    | Add    |
| Barrel          | `src/shared/speakerRecognition/index.ts`                                                                           | Add    |
| Harness         | `scripts/recognition-benchmark/` (cli, harness, corpus, scoring, adapters, privacy, policy/thresholds, EVALUATION) | Add    |
| npm / packaging | root `package.json` scripts; `electron-builder.yml` exclude                                                        | Touch  |
| Tests           | `tests/unit/speakerRecognition/*`                                                                                  | Add    |
| Docs            | ticket / master / this log                                                                                         | Touch  |

No production enrollment/template store (VRS-280). No IPC/UI. No biometrics in `speakerIdentity/`. No real embedding model packaging.

### Duplication check

- Fork **VRS-275** structure (`scripts/diarization-benchmark` + `SELECTED_DIARIZATION_PROFILE`), do not extend diarization adapters with identity.
- Reuse consent/`profileVersion` contracts from VRS-277 for protocol docs; do not duplicate Zod identity types.
- Templates never enter `speakerIdentity/` (`FORBIDDEN_BIOMETRIC_COLUMNS` stays).
- Demographic limitations = narrative/condition axes only — never protected-trait columns.

### Interface proposal

- `SELECTED_SPEAKER_RECOGNITION_PROFILE` with `selectedProfile: 'manual_baseline'`,
  `recognitionCapability: 'BLOCKED'`, `suggestionOnly: true`, live recognition forbidden.
- Profiles: `manual_baseline` PASS (no biometric recognition); `hash_embedding_stub` /
  `enrollment_agg_stub` DEFER; `real_model_shipped` UNAVAILABLE.
- Metrics: FAR/FRR/EER, top-k, open-set unknown, calibration, session drift, mic/condition
  breakdowns, latency/RSS/disk/package, template inversion + licence + deletion pins.
- Adapters: enroll/score/deleteTemplate — harness-local; report must not embed vectors.
- npm: `benchmark:recognition`, `benchmark:recognition:gates`.

### Edge cases

No real model; empty enrollment → unknown; consent required for future soak; templates never
leave device / excluded from telemetry; deletion stub + reserved `voice_biometric_templates`
cascade; open-set prefers unknown over false accept; live/renderer blocked; no fabricated PASS.

### Test plan

Profile invariants; adapter honesty; gates (manual PASS floors; stub/real fabricated PASS →
BLOCKED); privacy leakGuard; scoring fixtures; existing identity biometric invariant stays green;
`npm run benchmark:recognition:gates` exit 0.

### Scope decision

Ship harness + freeze + BLOCKED capability. Do **not** vendor an embedding model or open
VRS-280. Same honesty rule as VRS-275 selecting `manual_baseline`.

### Dependencies

VRS-276 Complete · VRS-277 Complete · VRS-278 merged (PR #201).
