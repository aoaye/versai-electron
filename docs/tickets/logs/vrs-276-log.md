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
