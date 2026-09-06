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

## Progress

**Date:** 2026-09-05  
**Status:** In review — one pass; VRS-280 remains blocked

### Shipped scope

- **Shared freeze — `src/shared/speakerRecognition/`**
  - `recognitionProfile.ts`: `SELECTED_SPEAKER_RECOGNITION_PROFILE` with `selectedProfile: 'manual_baseline'`, `recognitionCapability: 'BLOCKED'`, `suggestionOnly: true`, `manualAssignmentFallback: 'manual_baseline'`, `liveRecognition.allowed: false`, privacy (`forbidAudioOffDevice`, `forbidEmbeddingOffDevice`, `forbidTemplateOffDevice`, `forbidTemplateInTelemetryOrExport`, `requiresVoiceEnrollmentConsent`, `requiresRetainedRecordingOptIn`), allocation (`allowedSurfaces: ['post_service']`, `maxEnrolledSpeakers`, `maxTrialsPerRun`).
  - Profile decisions: `manual_baseline` PASS (claimedShippable true — no biometric recognition); `hash_embedding_stub` DEFER; `enrollment_agg_stub` DEFER; `real_model_shipped` UNAVAILABLE.
  - Helpers: `assertPostServiceOnly`, `recognitionManualFallback`, `isRecognitionProfileShippable`, `isRecognitionCapabilityBlocked`.
  - `recognitionGates/{types,evaluateGates,index}.ts`: FAR/FRR/EER/top-1/top-5/open-set/calibration/drift/latency/RSS/disk/packageDelta gates + procedural gate table (`packagedWindows/macOS/Linux`, `consentedEnrolmentSoak`, `realModelPackagingSoak`, `liveRecognition`), fabricate-PASS → BLOCKED, policy↔constant sync (also enforces `recognitionCapability` sync), `templatesDeletedAfterRun` gate, `templateVectorLeakedInReport` privacy gate.
  - `index.ts` barrel.
- **Harness — `scripts/recognition-benchmark/`**
  - Nested npm package (`versai-recognition-benchmark`) with `tsx` only; `benchmark`, `benchmark:validate`, `benchmark:gates`, `benchmark:write-fixture` scripts.
  - `capability-policy.v1.json` + `thresholds.v1.json` mirror VRS-275 shape with recognition-specific gates.
  - `README.md` + `EVALUATION.md` published with metrics tables, licence n/a note, deletion path, template inversion / attack surface notes, and explicit "VRS-280 remains blocked".
  - Adapter contract: `enroll` / `score` / `deleteTemplate` / `deleteAllTemplates` / `runtimeSnapshot` / `templatesEmpty`; templates live only in harness memory, never persisted, never surfaced on any adapter method.
  - Adapters: `manualBaselineAdapter` (declaredStatus=`ok`, always returns unknown), `hashEmbeddingStubAdapter` (declaredStatus=`DEFER`, cosine similarity), `enrollmentAggStubAdapter` (declaredStatus=`DEFER`, centroid), `realModelStubAdapter` (declaredStatus=`UNAVAILABLE`, never enrols).
  - Scoring: FAR/FRR/EER threshold sweep, top-1/top-5, open-set unknown reject / false accept, expected calibration error (10 bins), session drift (`sameSession → nextMonth` FAR delta), per-condition breakdowns (mic × room × noise × sessionAge × language), p95 latency/audio-second, RSS/disk/package delta, template-vector-leak scanner on serialised report.
  - Corpus: procedural — 8 enrolled speakers × 3 enrolment samples + 4 unknown speakers, 24 trials per enrolled + 8 trials per unknown, 32-D pseudo-embeddings (never a real biometric representation), deterministic seeding, `fixtures/synthetic-corpus.v1.json` checked in for byte parity.
  - Privacy: `leakGuard.ts` wraps fetch + http/https; `attackSurface.ts` publishes template inversion / replay / open-set blindspot / reporting-leak notes.
  - CLI: `--validate-only`, `--evaluate-gates` (with or without a supplied `--report`), `--write-fixture`, `--policy`, `--thresholds`, `--out`.
- **Wiring**
  - Root `package.json`: `benchmark:recognition`, `benchmark:recognition:gates`.
  - `electron-builder.yml`: `!scripts/recognition-benchmark/**` excluded from the shipped app.
  - No production code paths import the harness; no IPC surface added; no UI wiring.
- **Tests — `tests/unit/speakerRecognition/`**
  - `recognitionProfile.test.ts`: freezes constants (selected/capability/suggestion-only/manual fallback), profile decisions, shippability, privacy + allocation, `assertPostServiceOnly` guard, profile id list.
  - `recognitionAdapters.test.ts`: manual never matches; hash + enrollment aggregation stubs DEFER + template deletion contract; `real_model_shipped` UNAVAILABLE + never enrols; empty enrolment → unknown; deleteTemplate removes only the requested speaker; harness report captures privacy + allocation invariants + `templatesDeletedAfterRun`; report JSON carries no long numeric arrays (template-vector guard).
  - `recognitionGates.test.ts`: PASS/DEFER/UNAVAILABLE happy path; FAR/top1/session drift threshold BLOCKED; live recognition, leak guard, template vector leak, renderer/live execution → non-zero; `templatesDeletedAfterRun: false` → BLOCKED with `deleteTemplate` evidence; fabricated PASS on stubs/real → non-PASS; policy/constant drift detection for `selectedDefault.profile` and `recognitionCapability`.
  - `recognitionPrivacy.test.ts`: leakGuard trip on fetch, `reportExfilAttempt`, install idempotence.
  - `recognitionScoring.test.ts`: top-1/top-5, open-set metrics ignore enrolled trials, threshold sweep produces low EER on separable inputs, empty-impostor branch returns 0, calibration error penalises overconfident bins, session drift non-negative + bounded to [0,1].
  - `recognitionNoBiometricInvariant.test.ts`: `src/shared/speakerRecognition/` files declare no `FORBIDDEN_BIOMETRIC_COLUMNS`.
  - Existing `tests/unit/speakerIdentity/identityNoBiometricInvariant.test.ts` still passes.

### Quality gates

| Gate                                  | Result                                                                |
| ------------------------------------- | --------------------------------------------------------------------- |
| `npm run typecheck`                   | PASS (`typecheck:node` + `typecheck:web`)                             |
| `npm run lint`                        | PASS (0 errors, 0 warnings after `--fix`)                             |
| `npm test`                            | PASS (401 suites / 2 655 tests; recognition adds 6 suites / 44 tests) |
| `npm run benchmark:recognition:gates` | Exit 0 (`exitNonZero: false`, `recognitionCapability: BLOCKED`)       |

### Divergences from the plan

- The synthetic fixture is delivered as a **32-D pseudo-embedding matrix** (`vector: number[]`) rather than a raw speech representation. The design review left the fixture shape open; a vector-shaped fixture keeps the adapter contract honest (enrol/score/deleteTemplate) without any temptation to smuggle a real speaker model into the harness. The report guard scans for long numeric arrays and would flip `templateVectorLeakedInReport` if any adapter ever surfaced a vector back into the report.
- `manual_baseline` scores FAR/FRR = 0 by _definition_: it never matches and always defers to manual review, which is guaranteed to find the correct person. This is documented in `manualBaseline.ts` and asserted in `recognitionAdapters.test.ts`; the threshold JSON codifies the invariant with `maxFar: 0` / `minTop1: 1`.
- `assertPostServiceOnly` is exported from the recognition module directly rather than re-using the diarization guard, keeping the two modules independent so a future refactor of one does not silently affect the other.

### VRS-280 status

`recognitionCapability: 'BLOCKED'` in the shared constant, in the policy JSON, in the harness report, and in the gate evaluator output. Every reference to VRS-280 in the harness README / EVALUATION states that VRS-280 remains blocked until an independent ticket ships a real profile that PASSes the gates in this harness. No production enrolment, IPC, UI, or template store was added.

## Implementation review — iteration 1

Independent reviews after the implement pass:

- [Bugbot](a017e3c1-8ff0-4ecf-9ab6-0cb4d397efd8): **CHANGES_REQUIRED** (1 high) —
  stub fabricated `ok`/`PASS` downgraded capability to BLOCKED but did not flip
  `exitNonZero` (stubs have `requiredSyntheticRegression: false`), unlike
  `real_model_shipped`.
- [Security Review](b92e9ec1-a113-4f1e-8fdd-79281ebe9c6c): **PASS** (no medium+).

### Fixes

1. Gate exit loop now inspects raw report adapter status for
   `hash_embedding_stub`, `enrollment_agg_stub`, and `real_model_shipped` —
   any `ok`/`PASS` is a hard failure with an explicit exit reason.
2. Gate test asserts `exitNonZero` + reason match for fabricated stub PASS.
3. Regenerated `fixtures/synthetic-corpus.v1.json` (byte-parity with
   `stableStringify`) and added it to `.prettierignore` so lint-staged cannot
   reformat it out of sync with the generator (same pattern as diarization).

### Re-verify

- `npm run typecheck` — pass.
- `npm run lint` — pass.
- `npm run benchmark:recognition:gates` — exit 0 (`recognitionCapability: BLOCKED`).
- `npm test` — 401 suites (1 skipped); **2655** tests pass.

## Completion summary

Merged PR [#205](https://github.com/aoaye/versai-electron/pull/205) into `main`
(`735aebe`). Shipped the recognition benchmark harness, froze
`SELECTED_SPEAKER_RECOGNITION_PROFILE` to `manual_baseline` with
`recognitionCapability: 'BLOCKED'`, and kept VRS-280 closed. Iteration-1 Bugbot
fix treats fabricated stub `ok`/`PASS` as a hard gate failure. Status → Complete.
