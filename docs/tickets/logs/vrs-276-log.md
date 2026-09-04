# VRS-276 Log — Integrate post-service speaker diarization with transcript evidence

## Design Review

**Date:** 2026-09-04  
**Verdict:** Proceed — ONE PASS (no slices)  
**Basis:** Explore map ([Explore VRS-276 reuse paths](9bfdaf07-6715-4639-b81b-a14bea36001e)); VRS-275 freeze = `manual_baseline`

### Blast radius

| Area               | Path                                                                            | Action |
| ------------------ | ------------------------------------------------------------------------------- | ------ |
| Contracts          | `src/shared/speakerDiarization/diarizationRun.ts` (+ barrel)                    | Add    |
| Schema / migration | `0035_speaker_diarization.sql`, `src/db/schema.ts`                              | Add    |
| Repository         | `src/db/repositories/diarizationRepository.ts`                                  | Add    |
| Cascade            | `serviceUnderstandingPurge.ts`, `transcriptRepository.deleteTranscriptForRun`   | Touch  |
| Host + adapter     | `src/main/speakerDiarization/{speakerDiarizationHost,manualBaselineAdapter}.ts` | Add    |
| Wiring             | `serviceEvents.ts` endRun; IPC handler + preload + `versaiApi`                  | Touch  |
| Tests              | `tests/unit/speakerDiarization/*`, repository + IPC                             | Add    |

No live diarization. No ML model. No identity/person fields (VRS-277+).

### Duplication check

- Mirror `serviceFactsHost` / `transcriptRepository.startAnalysisRun` provenance — do not invent a second analysis-run system.
- Reuse `shouldYieldArchiveIngest` for live preempt.
- Reuse `SELECTED_DIARIZATION_PROFILE` + `assertPostServiceOnly` — first production consumer.
- Production adapter = honest `manual_baseline` (anonymous `unknown` clusters from transcript spans / whole-recording fallback). Heuristic stubs stay DEFER and are **not** wired.

### Interface proposal

- Feature/task: `speaker-perception` / `speaker.diarize`
- Tables: `diarization_runs`, `speaker_clusters`, `speaker_turns` (cascade off `service_runs`; analysisRunId set-null)
- Host: schedule / regenerate / cancel / flush; retention OFF or missing finalized recording → no-op
- IPC: operator-gated list/get/regenerate/cancel/listTurns/delete
- Rerun versioning: new run version; reviewer turns preserved or marked stale on transcript hash change (never silent overwrite)

### Edge cases

No recording / retention OFF; null timing gaps; overlap explicit; cancel/crash; live yield pause; corrupt missing sidecar; purge with recording/transcript delete; assertPostServiceOnly on wrong surface.

### Test plan

Adapter honesty; repository versioning + cascade; host preempt/cancel/rerun/stale; IPC operator gate; provenance pins; typecheck/lint/npm test.

### Scope cuts

- Identity enrollment/recognition → VRS-277/279/280
- Review UI → VRS-278
- Real model packaging → separate ticket / VRS-275 BLOCKED lane
- Live diarization → BLOCKED

### Late brief alignment ([Explore VRS-276 design brief](8a528785-7ce7-4051-9765-81a4cd5e131b))

- Production `manualBaselineAdapter` is **new** (does not ship the benchmark gold-label adapter).
- Reruns supersede versions (timeline CURRENT/SUPERSEDED style); prior turns kept for VRS-278.
- Static invariant: no identity/person columns in schema/contracts.
- Migration remains **0035** (not 0033).

## Progress

**Date:** 2026-09-04

### What shipped

- Contracts + barrel: `src/shared/speakerDiarization/{diarizationRun,adapter}.ts`;
  index re-exports `SPEAKER_DIARIZE_{FEATURE_ID,TASK_ID,CONFIG_VERSION}`,
  `DiarizationRun`, `SpeakerCluster`, `SpeakerTurn`, adapter input/output types,
  Zod schemas, and `FORBIDDEN_IDENTITY_COLUMNS` for the static invariant.
- Schema + migration: `0035_speaker_diarization.sql` creates
  `diarization_runs`, `speaker_clusters`, `speaker_turns`; cascades from
  `service_runs`; `analysis_run_id` is `SET NULL`. Drizzle definitions live in
  `src/db/schema.ts`. No identity/person/enrollment/embedding columns.
- Repository (`src/db/repositories/diarizationRepository.ts`):
  `startDiarizationRun` opens a new `CURRENT` version and marks any prior
  `CURRENT` `SUPERSEDED`; `completeDiarizationRun` writes clusters + turns
  atomically, honours reviewer preserve/stale copies, and syncs the
  provenance analysis run status. Also: `listDiarizationRunsForService`,
  `getLatestDiarizationRun`, `getDiarizationRun`, `listTurnsForRun`,
  `listClustersForRun`, `listUnknownTurns`, `listReviewerTurnsForCurrentRun`,
  `markTurnsStale`, `supersedeCurrentDiarizationRun`,
  `closeOpenDiarizationRunsForInterruptedRuns`, `purgeDiarizationForRun`,
  `summarizeDiarizationRun`. Every cluster insert runs
  `assertAnonymousClusterLabel`.
- Adapter (`src/main/speakerDiarization/manualBaselineAdapter.ts`):
  production `manual_baseline` — asserts post-service, generates exactly
  one anonymous `unknown` cluster and one turn per committed transcript
  segment, or a single whole-recording turn if the transcript is empty.
  Every turn is emitted with `speakerClusterIndex: null` and
  `confidence: null`. Cooperates via `AbortSignal` and `yieldIfBusy`.
- Host (`src/main/speakerDiarization/speakerDiarizationHost.ts`):
  `scheduleDiarizationForRun` / `regenerateDiarizationForRun` /
  `cancelDiarizationForRun` / `deleteDiarizationForRun` /
  `getCurrentDiarizationRun` / `listDiarizationTurns` /
  `listDiarizationClusters` / `getDiarizationSummary` / `flushDiarization`.
  Retention gate rejects `transcriptRetentionMode === 'OFF'` and any run
  without a finalized recording sidecar; the host reads reviewer turns
  from the pre-supersede `CURRENT` version, partitions preserve vs. stale
  by transcript `contentHash` coverage, and completes the new version
  with both buckets. Live workload yield uses `shouldYieldArchiveIngest`;
  `AbortController` unblocks both the yield loop and the adapter.
- IPC (`src/main/ipc/handlers/speakerDiarization.ts` +
  `src/main/ipc/registerIpcHandlers.ts` + `src/preload/index.ts` +
  `src/shared/ipc/versaiApi.ts`): eight operator-gated channels
  (`speakerDiarization:{getCurrent,getSummary,list,listTurns,listClusters,regenerate,cancel,delete}`).
  Unauthorized senders receive `{ success: false, error: 'Unauthorized' }`
  from `wrapHandler`.
- Wiring: `serviceEvents.ts` `endRun` now schedules and awaits diarization
  after notes and before the SAVE_LOCAL prune so retention purges can
  cascade. `src/main/index.ts` calls
  `closeOpenDiarizationRunsForInterruptedRuns` after the transcript
  retention reconcile on startup, so a crash mid-diarization does not
  leave a `RUNNING` row hanging.
- Cascade: `purgeServiceUnderstandingForRun` (facts purge) and
  `deleteTranscriptForRun` now also purge diarization runs / turns /
  clusters via `purgeDiarizationForRun`; results are surfaced through
  `TranscriptDeleteResult`.

### Divergences from the design review

- The reviewer-preserve/stale snapshot is taken **before** opening the
  new version — the original design brief was ambiguous on ordering, and
  reading `listReviewerTurnsForCurrentRun` after `startDiarizationRun`
  would have returned an empty set because the new run is already
  `CURRENT`. This is the bug the host test caught; fix committed in the
  same pass.
- `FORBIDDEN_IDENTITY_COLUMNS` intentionally omits the plain word
  `name` (kept `displayName` / `display_name`). Bare `name` matches
  unrelated JS such as `Error.name`, `fileName`, and device topology
  fields; the identity-flavoured forms are already covered.

### How to trigger

- Production: end a service run with transcript retention set to
  `SAVE_LOCAL` (or `SESSION_ONLY`) and a finalized recording sidecar.
  `serviceEvents:endRun` schedules and awaits diarization automatically.
- Operator regenerate: `versaiApi.speakerDiarization.regenerate(runId)`
  (or `speakerDiarization:regenerate` over IPC). Same retention +
  finalized-recording gate.
- Programmatic (main process):
  `import { regenerateDiarizationForRun } from 'main/speakerDiarization/speakerDiarizationHost'`.

### Gates

- `npm run typecheck` — pass (node + web projects).
- `npm run lint` — pass (0 errors, 0 warnings).
- `npm test` — 2452 pass, 1 skipped (0 new failures). New suites:
  `tests/unit/speakerDiarization/manualBaselineAdapter.test.ts` (6),
  `tests/unit/speakerDiarization/diarizationNoIdentityInvariant.test.ts` (9),
  `tests/unit/speakerDiarization/speakerDiarizationHost.test.ts` (9),
  `tests/unit/repositories/diarizationRepository.test.ts` (9),
  `tests/unit/ipc/speakerDiarizationHandlers.test.ts` (4).

### Known gaps / follow-ups

- Implementation review agent has not yet been run — this iteration only
  covers the design-review gate and the acceptance-criteria self-check.
  The ticket moves to **In review** for that review pass.
- VRS-278 will provide the reviewer UI. The stale/preserve pipeline is
  in place but no user-facing rendering exists yet.
- Recording purge notification: the host does not yet subscribe to
  recording deletion events. Deletion is caught on the next endRun /
  regenerate via the finalized-recording gate; a proactive
  supersede-on-recording-delete hook is out of scope for this ticket
  and would land alongside VRS-141 lifecycle updates.
- No real ML model path is wired. Only `manual_baseline` is honest and
  shippable per VRS-275; `energy_vad_heuristic` and
  `agglomerative_local_stub` remain DEFER and unwired.

## Implementation review — iteration 1

**Bugbot:** CHANGES_REQUIRED (2 findings)

- High: `closeOpenDiarizationRunsForInterruptedRuns` only finalized RUNNING
  rows for INTERRUPTED service runs — crash after ENDED left CURRENT RUNNING
  forever. Fixed: close every RUNNING diarization row on startup.
- Medium: preserved reviewer turns always wrote `speakerClusterId: null`.
  Fixed: carry forward `turn.speakerClusterId` for preserve and stale copies.
  Repository test asserts cluster assignment survives regenerate.

**Security review:** PASS (no medium+). Operator IPC gate; post-service only;
retention fail-closed; anonymous cluster assert; parameterized SQL; cascade purge.

## Completion summary

Shipped one-pass PR #197 (`fc20efc` merge). Post-service `speaker.diarize` with
migration 0035, CURRENT/SUPERSEDED versioning, honest `manual_baseline` adapter,
operator IPC, live preempt, and cascade purge. Review fixes: close all RUNNING
diarization rows on startup; preserve reviewer `speakerClusterId` across regenerate.
Next: VRS-277 identity contracts (separate tables — never columns on speaker_turns).
