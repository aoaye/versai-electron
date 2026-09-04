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

## Progress — 2026-09-04

**Implemented in one pass on branch `vrs-275`.**

### What shipped

- `src/shared/speakerDiarization/diarizationProfile.ts` — profile version, four
  profile ids, `SELECTED_DIARIZATION_PROFILE`, `DIARIZATION_PRIVACY_POLICY`,
  `DIARIZATION_ALLOCATION_POLICY`, `assertPostServiceOnly`,
  `diarizationManualFallback`, `isDiarizationProfileShippable`.
- `src/shared/speakerDiarization/diarizationGates/{types,evaluateGates,index}.ts`
  and barrel `src/shared/speakerDiarization/index.ts`. Live-disabled and
  leak-guard invariants trip the gate exit.
- `scripts/diarization-benchmark/` (nested npm package):
  - `src/corpus.ts` — 12 procedural synthetic sessions with room/noise/music/
    language/channel dimensions. No copyrighted speech; no network.
  - `src/adapters/{manualBaseline,energyVadHeuristic,agglomerativeLocalStub,realModelStub}.ts`
    with a shared `DiarizationAdapter` contract. `energyVadHeuristic` imports
    from `src/shared/audioVad` (hop, sensitivity, thresholds) instead of
    forking a second timing model.
  - `src/scoring.ts` — DER, confusion, overlap-miss, unknown/abstention,
    alignment error, latency (ms per audio second, p95), rss/disk/package
    delta, plus per-condition breakdowns.
  - `src/privacy/leakGuard.ts` — wraps `fetch` (and best-effort http/https)
    so any outbound network attempt sets `leakGuardTripped` and causes the
    gate evaluator to exit non-zero.
  - `src/harness.ts`, `src/cli.ts`, `capability-policy.v1.json`,
    `thresholds.v1.json`, `README.md`, `EVALUATION.md`, `reports/.gitignore`,
    `fixtures/synthetic-corpus.v1.json`.
- Root wiring:
  - `package.json` — `benchmark:diarization`, `benchmark:diarization:gates`.
  - `electron-builder.yml` — excludes `scripts/diarization-benchmark/**`.
  - `reports/` gitignored by its own `.gitignore` (mirror of VRS-268).
- Tests under `tests/unit/speakerDiarization/`:
  - `diarizationProfile.test.ts` — freeze on `manual_baseline`, live disabled,
    `assertPostServiceOnly` throws on renderer/live, unknown profile throws.
  - `diarizationAdapters.test.ts` — manual reproduces gold, energy VAD emits
    only `unknown`, agglomerative stays clustered (never gold speaker ids),
    real-model always UNAVAILABLE, breakdowns cover multiple dimensions.
  - `diarizationGates.test.ts` — PASS/DEFER/UNAVAILABLE matrix, fail-closed on
    live-diarization claim, leak-guard tripped, renderer/live execution,
    fabricated PASS on any non-shippable profile.
  - `diarizationPrivacy.test.ts` — leakGuard trips on `fetch` after install,
    `reportExfilAttempt` trips guard, install is idempotent.

### Divergences from the plan

- **Leak guard is ESM-frozen for `node:http`/`node:https`.** In `tsx` (ESM)
  the built-in `http`/`https` module namespaces are read-only, so the guard
  logs a warning and keeps the `fetch` guard active. In ts-jest (CJS) the
  reassignment succeeds. Documented in `leakGuard.ts` and the EVALUATION
  fail-closed rules; the guard still trips the report + exit path via
  `fetch` and `reportExfilAttempt`.
- **`agglomerativeLocalStub` is DEFER regardless of numbers.** The stub's
  cluster labels come from a hash-embedding keyed on segment index (not the
  gold speaker id), so it cannot fabricate gold accuracy. `evaluateGates`
  additionally clamps any non-shippable profile that reports `ok`/`PASS`
  down to `BLOCKED`.
- **No consented soak in CI.** `consentedCorpusSoak` remains a procedural
  DEFER; the CLI supports `--validate-only` and `--evaluate-gates` but does
  not download or accept audio inputs.
- **Fixture is a single-size procedural corpus** (12 sessions, 30–60 s each,
  2–4 gold speakers). Unlike VRS-268's small/medium split, diarization
  quality signal comes from condition dimensions per session, not corpus
  size — so the harness varies conditions instead of scaling row count.

### Quality gates (all green)

- `npm run typecheck` — 0 errors (node + web).
- `npm run lint` — 0 errors, 0 warnings (eslint --cache).
- `npm test` — 367 suites, 2404 tests passed, 1 skipped (unrelated).
- `npm run benchmark:diarization:gates` — exit 0.
  `manual_baseline` PASS; `energy_vad_heuristic` DEFER;
  `agglomerative_local_stub` DEFER; `real_model_shipped` UNAVAILABLE.
  Procedural gates: `packagedWindows/macos/linux` DEFER,
  `consentedCorpusSoak` DEFER, `realModelPackagingSoak` BLOCKED,
  `liveDiarization` BLOCKED.

### Selected profile decision

- `SELECTED_DIARIZATION_PROFILE.selectedProfile = 'manual_baseline'`.
- `manualAssignmentFallback = 'manual_baseline'` for every UNAVAILABLE /
  BLOCKED / DEFER outcome — the frozen fallback overrides any threshold
  fiddling.
- `liveDiarization.allowed = false` in privacy policy; enforced by
  `assertPostServiceOnly` and gate `exitReasons`.

### Remaining DEFERs / gaps (honestly recorded, do not fabricate)

- Packaged OS runs on Windows / macOS / Linux (`proceduralGates.packaged*`).
- Consented retained-recording soak (`consentedCorpusSoak`).
- Real-model packaging + licence + accuracy soak
  (`realModelPackagingSoak` — BLOCKED, separate ticket).
- Live diarization (`liveDiarization` — BLOCKED, not scoped).
- Production integration (task registration, IPC surface) — VRS-276.

### Ready for implementation review

- Status moved `In progress` → `In review`.
- No PR opened yet (per instructions).

## Implementation review — iteration 1

**Bugbot:** CHANGES_REQUIRED (1 medium)

- DER false-alarm undercounted music frames when overlap speech painted before
  music left a stale `speakerId`. Fixed in `scoring.ts`: music raster clears
  speaker/overlap; FA counts `(speakerId === null || music)`. New
  `diarizationScoring.test.ts` covers the overlap→music case.

**Security review:** PASS (no medium+). Synthetic-only corpus; live disabled;
real_model cannot fabricate PASS; harness excluded from electron-builder;
leakGuard meaningful for fetch on CI path.

## Completion summary

Shipped one-pass PR #195 (`6482e39` merge). Offline diarization benchmark +
`SELECTED_DIARIZATION_PROFILE` freeze to `manual_baseline`; live diarization
disabled; real-model lane UNAVAILABLE/BLOCKED. Bugbot DER music false-alarm fix
and Prettierignore for byte-stable fixture included. Next: VRS-276 production
integration of `manual_baseline` only.
