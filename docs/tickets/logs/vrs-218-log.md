# VRS-218 — Persist service transcripts and analysis provenance

**Ticket:** VRS-218
**Epic:** 38 — Service Understanding & Reviewed Notes
**Status:** In progress
**Opened:** 2026-09-03

## Design Review

**Date:** 2026-09-03
**Tree:** workspace `versai-electron` (design review before implementation)
**Verdict:** **Proceed** (scoped first ship; do not invent a new ticket number)

### Blast radius

| Module                                                                         | Why                                                                                  |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| **New** `src/shared/serviceTranscript.ts`                                      | Retention mode, session/segment/correction/analysis-run contracts + Zod              |
| `src/db/schema.ts` + new migration (~`0027`)                                   | `transcript_sessions`, `transcript_segments`, `analysis_runs`                        |
| **New** `src/db/repositories/transcriptRepository.ts` (name TBD)               | Session lifecycle, transactional segment append, corrections, analysis runs, cleanup |
| **New** `src/main/transcription/transcriptPersistService.ts` (name TBD)        | Bridge VRS-138 revisions → durable segments; retention gate                          |
| `src/main/ipc/handlers/transcription.ts`                                       | Pass hypothesis timing into persist path on revision; open/close session hooks       |
| **New** `src/main/ipc/handlers/serviceTranscript.ts` (or extend transcription) | Operator-gated IPC for sessions/segments/corrections/analysis/export/delete          |
| `registerIpcHandlers`, `preload/index.ts`, `versaiApi.ts`                      | New API surface                                                                      |
| `serviceEventRepository` / `serviceEvents` end/discard paths                   | Hook SESSION_ONLY cleanup; cascade already deletes via FK on discard                 |
| `AppSettings` + Audio/settings search + preflight catalogue                    | Transcript retention mode (separate from recording)                                  |
| Tests                                                                          | Repository, persist writer, retention modes, IPC auth, migration, interrupt          |

**Must not:** Upload paths; typed phase/topic/note tables (VRS-220+); VRS-141 recording merge; invent service runs on transcription start; persist provisional tails; mutate cited segment rows in place.

**Callers of interfaces being extended:**

- `TranscriptStabilizer.ingest` / `transcription:stabilized` consumers (panel, lyric tracking) — keep broadcast contract; persistence is additive beside it.
- `endRun` / `discardRun` / `markInterruptedOnStartup` — must coordinate retention cleanup without touching factual events.
- Downstream VRS-219+ will import the shared contracts; first ship must keep them stable.

### Duplication check

- **No** existing transcript session/segment tables. Plan tables and `service_events` stay factual/plan-only.
- **Reuse** VRS-161 append-only + `supersedes_*` pattern and VRS-174 clock µs / `transcriptMsAdapter`.
- **Reuse** operator-sender + `wrapHandler` + Zod IPC pattern from `serviceEvents` / `transcription`.
- **Do not** reuse `StructuredGenerationProvenanceStore` (in-memory, lyric/slide SG) for SQLite `analysis_runs`.
- **Do not** fold into `recording/retention.ts` — recording is file-backed WAV; transcript retention is DB text with different consent.

### Interface proposal

```text
TranscriptionHost.onHypothesis
  → TranscriptStabilizer.ingest → broadcast stabilized (unchanged)
  → TranscriptPersistService.onHypothesis(hypothesis, snapshot)
       if retention !== OFF && open service_run && snapshot.revision
         → open/ensure transcript_session
         → append transcript_segment (committed delta only)
         → map windowStart/End ms → service µs (TRANSCRIPT_MS / nowServiceUs)

Renderer / later Epic 38
  → serviceTranscript:* IPC (validated, operator-only)
Main
  → transcriptRepository + analysis_runs envelope
SQLite transcript_sessions / transcript_segments / analysis_runs
  FK → service_runs (ON DELETE CASCADE)
```

**Core types (sketch):**

- `TranscriptRetentionMode = 'OFF' | 'SESSION_ONLY' | 'SAVE_LOCAL'` (default `OFF`)
- `TranscriptSession` — `serviceRunId`, provider/model/backend/profile, language, `policyId`, status
- `TranscriptSegment` — id, sessionId, sequence, text, `startServiceUs`/`endServiceUs`, hypothesis window,
  contentHash, confidence/language nullable, `supersedesSegmentId` nullable
- `AnalysisRun` — feature/task ids, model/runtime/prompt/schema/config versions, input sequence bounds,
  source hashes, status `RUNNING|COMPLETE|SUPERSEDED|FAILED|CANCELLED`

**IPC (operator-gated):** session get/list; paged segments; `appendCorrection`; analysis-run
start/complete/fail/cancel/list; `exportSession`; `deleteTranscriptForRun`; retention settings read via
existing settings path.

### Edge cases and failure modes

| Case                                           | Behaviour                                                                                                                                          |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Retention `OFF`                                | No session/segment/analysis private writes                                                                                                         |
| Transcription without open run                 | No persist; do not auto-`startRun`                                                                                                                 |
| Provisional-only snapshot (`revision == null`) | No durable write                                                                                                                                   |
| Committed shrink / rewrite                     | Append superseding segment; prior IDs remain readable                                                                                              |
| Clock gap / mapping fail                       | Persist with recorded gap / nullable end; no fabricated continuity                                                                                 |
| Concurrent appends                             | Transactional sequence allocation (same pattern as events)                                                                                         |
| `SESSION_ONLY` end                             | Export-if-requested then delete transcript + analysis rows; keep `service_events`                                                                  |
| `SAVE_LOCAL` end                               | Keep rows; later prune by age/size                                                                                                                 |
| Interrupt / restart                            | No partial rows; ACTIVE→INTERRUPTED does not invent transcript continuity; SESSION_ONLY purge still applies when operator ends/discards per policy |
| Discard run                                    | CASCADE removes transcript/analysis with the run                                                                                                   |
| Upload                                         | None — no network API for transcript content in this ticket                                                                                        |

### Test plan

- **Unit / repository:** sequence uniqueness, immutability, supersede resolvability, cascade on discard, SESSION_ONLY cleanup preserves events, OFF writes nothing, SAVE_LOCAL retains after end.
- **Unit / persist writer:** provisional never stored; delta text from revision; timing from hypothesis windows; gap path.
- **Unit / IPC:** unauthorized sender rejected; happy-path session/segment/analysis/correction/export.
- **Migration:** `createTestDatabase` empty + preexisting content.
- **Interrupt:** markInterrupted + reopen; no partial segments; policy-respecting purge on explicit end.
- **Static:** grep/API audit that no upload job references transcript export destinations.
- Quality gates: `typecheck`, `lint`, `npm test`.

### Size / split

Full ticket is large (schema + live writer + retention + analysis envelope + settings/preflight + export/prune) but **one concern**: durable transcript evidence + provenance envelope.

**Do not split** into a new ticket number for Epic 38 sequencing (VRS-219+ already block on VRS-218). Instead ship **Slice A** first (contracts, tables, fail-closed writer, retention modes, analysis envelope, corrections, SESSION_ONLY cleanup, tests), then **Slice B** (SAVE_LOCAL prune + export polish) before marking Complete.

If Slice A + B threaten reviewability in one PR, open the PR after Slice A with remaining acceptance items tracked in the ticket log — still one ticket.

### First-ship implementation steps (concrete)

1. Status already → In progress; implement from this log.
2. Add `src/shared/serviceTranscript.ts` contracts + Zod.
3. Drizzle tables + migration; repository with transactional append/cleanup.
4. `TranscriptPersistService` + wire from transcription hypothesis path (revision + timing).
5. Hook `endRun` for SESSION_ONLY cleanup; cascade via FK on discard.
6. Operator IPC + preload + `versaiApi`.
7. Settings default `OFF` + preflight catalogue line.
8. Slice A tests + quality gates.
9. Slice B prune/export polish → full acceptance → implementation review.

**Verdict:** Proceed.

## Implementation (Slice A + B)

**Date:** 2026-09-03

### Shipped

- Shared contracts: `src/shared/serviceTranscript.ts` (retention, session/segment, analysis envelope, Zod).
- Schema + migration `0027_transcript_persistence.sql`: `transcript_sessions`, `transcript_segments`, `analysis_runs` with FK cascade on `service_runs`.
- Repository: transactional append, corrections via supersede, analysis start/complete/list, export, delete, SESSION_ONLY purge, SAVE_LOCAL age+size prune.
- Persist writer: `transcriptPersistService` on VRS-138 revision only (committed delta; rewrite supersedes tip; never provisional); gated by retention + ACTIVE `service_run`.
- `endRun` SESSION_ONLY purge; SAVE_LOCAL closes session; discard cascades via FK.
- Operator IPC `serviceTranscript:*` + preload + `versaiApi`; settings `transcriptRetentionMode` (default OFF), days, max MB; Audio settings + search; preflight `transcript.retention` row.
- Tests: repository retention/cascade/export/prune; persist OFF/provisional/delta/rewrite; IPC auth + OFF gate; preflight catalogue.
- Quality gates: typecheck, lint, `npm test` green.

### Divergences / notes

- Segment service µs uses `nowServiceUs()` at commit time; hypothesis window ms stored for later mapping polish (TRANSCRIPT_MS adapter available).
- Interrupt marks run INTERRUPTED without inventing transcript continuity; SESSION_ONLY purge still happens on explicit `endRun` / discard / delete.
- No upload path exists for transcript export (local JSON only).

## Implementation Review — Iteration 1

**Date:** 2026-09-03  
**Reviewers:** bugbot + independent generalPurpose  
**Overall:** CHANGES_REQUIRED

### Findings addressed

1. **SAVE_LOCAL prune was dead** — wired `runTranscriptRetentionFromSettings` on app startup (after interrupt reconcile) and after `serviceEvents:endRun` (mirrors recording prune-on-start/stop).
2. **Interrupt/restart unverified** — `closeOpenSessionsForInterruptedRuns` + tests: SESSION_ONLY retains until explicit end; SAVE_LOCAL closes OPEN sessions without deleting segments.

### Remaining notes (non-blocking)

- Segment service µs still uses `nowServiceUs()` at both ends (window ms retained for later TRANSCRIPT_MS polish).
- `transcriptRetentionMaxMb` is settings-backed; Audio UI exposes mode + days (max MB via IPC prune defaults).

## Implementation Review — Iteration 2

**Date:** 2026-09-03  
**Reviewer:** independent re-review after iteration-1 fixes  
**Overall:** **PASS**

All seven dimensions PASS. Iteration-1 blockers (SAVE_LOCAL prune lifecycle + interrupt session close/tests) verified. Non-blocking notes unchanged (segment µs polish; max-MB UI optional).

## Completion Summary

**Date:** 2026-09-03  
**PR:** https://github.com/aoaye/versai-electron/pull/169 (merged)

Shipped durable transcript evidence and analysis-run provenance for Epic 38:

- Tables `transcript_sessions`, `transcript_segments`, `analysis_runs` (FK cascade on `service_runs`) with migration `0027`.
- Fail-closed retention default `OFF`; `SESSION_ONLY` purge on end keeps factual `service_events`; `SAVE_LOCAL` age/size prune on startup and after `endRun`.
- Persist path writes committed deltas only from VRS-138 revisions (never provisional tails); corrections supersede; operator IPC for read/correct/export/delete/analysis.
- Settings + preflight disclosure; quality gates and implementation review PASS.

**Issues resolved during review:** dead SAVE_LOCAL prune path wired into lifecycle; interrupt closes OPEN sessions with tests.

**Known follow-ups (non-blocking):** richer `TRANSCRIPT_MS` segment timing; optional max-MB settings UI.
