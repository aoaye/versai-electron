# VRS-221 — Build a correctable actual-service timeline

**Ticket:** VRS-221
**Epic:** 38 — Service Understanding & Reviewed Notes
**Status:** Complete
**Opened:** 2026-09-03
**Completed:** 2026-09-03

## Completion Summary

**Date:** 2026-09-03
**PRs:** #175 (contracts + segmenter), #176 (persistence + overrides + regenerate), #177 (IPC + summaries + Live invariant)

Shipped a versioned, correctable actual-service timeline as an advisory post-service projection:

- Pure `timeline-projection-v1` segmenter over tip-resolved `SERVICE_PHASE_CHANGED` and FACTUAL resource events (µs service time; gaps/UNCERTAIN explicit; no fill-forward).
- Persistence: timeline versions/segments, append-only overrides, conflict records; override remapping by structural interval across regenerations.
- Post-service build on `endRun` via `timelineHost` with retention-gated `analysis_runs`.
- Operator IPC: paged segment reads, compact summary, overrides, regenerate; preload `serviceTimeline` API.
- Live-mutation invariant: static import guard — timeline modules cannot reach Preview/Live control paths.

**Issues resolved:** (1) Instant AGENDA/SLIDE displays nested under later phases → point intervals. (2) Agenda `song` duplicated SONG\_\* → skip. (3) Override anchors lost after second regenerate → cross-version structural remap.

**Unblocks:** VRS-222 and downstream notes/review tickets.

## Design Review

**Date:** 2026-09-03
**Tree:** workspace `versai-electron` on branch `vrs-221` (design review before implementation; post–VRS-220 Complete)
**Blockers:** VRS-161 Complete · VRS-174 Complete · VRS-218 Complete · VRS-220 Complete (PRs #172/#173/#174)
**Verdict:** **Proceed** (one ticket; ship in reviewable slices — do not invent a new Epic 38 ticket number)

### Blast radius

| Module / area                                                      | Why                                                                                                                                                             |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **New** `src/shared/serviceUnderstanding/timeline/**`              | Pure projection: `ServiceTimeline` / `ServiceTimelineSegment` / overrides / conflicts; deterministic segmenter + merge rules; versioned policy/config constants |
| **New** `src/db/schema.ts` (+ migration)                           | Persisted timeline versions, segments, append-only overrides, conflict records (unlike VRS-220 phase rows-as-events)                                            |
| **New** `src/db/repositories/serviceTimelineRepository.ts`         | CRUD for versions/segments/overrides; paged reads; compact summaries                                                                                            |
| **Thin main** e.g. `src/main/serviceUnderstanding/timelineHost.ts` | Post-service build/regenerate; never on live hot path; no Preview/Live mutation                                                                                 |
| `src/shared/serviceEvents.ts`                                      | **Read-only consumer** of FACTUAL + `SERVICE_PHASE_CHANGED`; do not add timeline as a live automation event                                                     |
| `src/db/repositories/serviceEventRepository.ts`                    | Input stream via existing `list(runId, …)`                                                                                                                      |
| VRS-174 clock mapping                                              | Explicit `GAP` / discontinuity intervals; no invented continuity                                                                                                |
| VRS-218 `analysis_runs`                                            | Envelope for timeline build provenance                                                                                                                          |
| `src/shared/serviceUnderstanding/phase/**`                         | Consume closed `SERVICE_PHASES` / `UNCERTAIN`; do **not** re-run recognizer inside segmenter                                                                    |
| IPC / preload                                                      | Paged reads + correction/regenerate; reject Live/Preview mutation paths                                                                                         |
| Tests                                                              | `tests/unit/serviceUnderstanding/timeline/**` (+ repository/IPC invariants)                                                                                     |
| Docs                                                               | This log + ticket plan updates if slices diverge                                                                                                                |

**Must not touch in this ticket:**

- Preview / Live / presentation / ASR / lyric / scripture priority APIs
- Plan-vs-actual → **VRS-222**
- Topic / notes → **VRS-223–VRS-225**
- Review UI → **VRS-226**; epic gate → **VRS-227**
- Media/clip contracts → **VRS-298**
- Rewriting FACTUAL events or transcript segments
- Re-implementing phase FSM (VRS-220)

**Callers / downstream:** VRS-222, VRS-224–227, VRS-298.

### Duplication check

| Existing                                   | Reuse vs avoid                                                                                       |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| VRS-220 `SERVICE_PHASE_CHANGED`            | **Project from INTERPRETED tip events** into intervals. Do not re-score or fork a second recognizer. |
| VRS-161 factual stream                     | Sole source for song/scripture/presentation occurrences.                                             |
| VRS-174 clock mapping                      | Surface gaps/discontinuities; convert ms↔µs via existing helpers.                                    |
| VRS-218 `analysis_runs` + tip supersession | Provenance envelope; tip resolution spirit for phase events.                                         |
| VRS-222                                    | Do **not** embed planned-vs-actual here.                                                             |

**No second copy of** `SERVICE_PHASES` — import from phase/replay contracts.

### Interface proposal

```text
FACTUAL events + SERVICE_PHASE_CHANGED (tip) + clock mapping + analysis_run envelope
  → ServiceTimelineSegmenter (deterministic intervalization + factual attachments)
  → ServiceTimelineVersion (immutable projection)
  → Operator overrides (append-only)
  → Regenerate → new version + reapply valid anchors → Conflict[]
  → Paged reads / compact summaries (IPC, post-service)
```

**Named types:** `ServiceTimeline`, `ServiceTimelineSegment` (`PHASE` | `GAP` | `CLOCK_DISCONTINUITY`), `TimelineLinkedResource`, `TimelineOverride`, `TimelineConflict`, `ServiceTimelinePolicy`, feature/task ids `service-understanding` / `timeline-projection`.

**Decisions:**

1. Projection over events — FACTUAL remains authoritative.
2. Phase intervals from INTERPRETED tips (supersession tip resolution).
3. Gaps and `UNCERTAIN` stay explicit — no fill-forward across gaps/missing tips.
4. Song/scripture/presentation from FACTUAL only.
5. Corrections append-only; regeneration exposes conflicts.
6. Post-service / advisory — no Live automation.
7. Canonical time is service µs.
8. Resources nest inside phase segments as attachments (YAGNI for resource-only bands).

### Edge cases / failure modes

No phase events → empty/GAP-only + FACTUAL attach. Only `UNCERTAIN` → keep label. Rapid tips → deterministic `(startMs, sequence)` order. Clock `GAP` → discontinuity segment. Interrupted run → end at last known time. Open song → open-ended resource. Stale override anchors → `TimelineConflict`. Retention OFF → no fabricated transcript confidence. Long runs → paged reads. Dual-run determinism. No Live control imports.

### Test plan

Contracts Zod; segmenter (tips, UNCERTAIN, gaps, interrupted, clock); factual attach; corrections + regenerate conflicts; determinism; repository/IPC; Live-mutation invariant; quality gates.

### Size / split advice

**Do not split into a new ticket number.** Slices:

1. **Slice A:** contracts + pure deterministic segmenter + unit tests (no DB/IPC).
2. **Slice B:** persistence + overrides + regenerate + analysis_run envelope.
3. **Slice C:** paged reads + summaries + IPC + Live-mutation invariant; full AC + implementation review.

### First-ship recommendation

**Slice A** — shared timeline contracts + deterministic segmenter over `SERVICE_PHASE_CHANGED` tips and FACTUAL resource events.

**Overall verdict:** Proceed — keep one ticket; start with Slice A.

## Slice B progress

**Date:** 2026-09-03
**Status:** Complete (persistence + overrides + regenerate + analysis_run envelope; no IPC)

### Shipped

- Migration `0028_service_timeline.sql` + Drizzle schema for versions, segments, overrides, conflicts
- `src/shared/serviceUnderstanding/timeline/regenerator.ts` — `reapplyOverrides` (relabel, split, merge, adjust_boundary, mark_unknown; stale anchors → conflicts)
- `src/db/repositories/serviceTimelineRepository.ts` — `buildAndPersistTimeline`, `getCurrentTimeline`, `appendOverride`, `regenerateTimeline`, `listTimelineConflicts`; fresh UUIDs per persisted version; override anchor remap on regenerate
- `src/main/serviceUnderstanding/timelineHost.ts` — post-service async build gated on retention (`recordAnalysisRun` when SESSION_ONLY / SAVE_LOCAL)
- `serviceEvents:endRun` — schedules timeline build after phase flush
- Tests: `regenerator.test.ts` (4), `serviceTimelineRepository.test.ts` (3)

### Quality gates (Slice B)

- `npx jest tests/unit/serviceUnderstanding/timeline/regenerator.test.ts tests/unit/repositories/serviceTimelineRepository.test.ts` — 7 passed
- `npm run typecheck` — 0 errors

### Next

- **Slice C:** paged reads + summaries + IPC + Live-mutation invariant; full AC + implementation review

## Implementation Review — Slice B (iteration 1)

**Date:** 2026-09-03
**PR:** https://github.com/aoaye/versai-electron/pull/176
**Reviewer:** Bugbot
**Finding:** Override anchors lost after second regenerate — `remapOverrideTargets` only looked at prior CURRENT version IDs and matched including `phase`, so relabel overrides became stale.
**Fix:** Resolve anchors from any persisted segment id; structural match on `(kind, startServiceUs, endServiceUs)` only; regression test for third regenerate retaining PRAYER relabel.

## Slice C progress

**Date:** 2026-09-03
**Status:** Complete (paged reads + summaries + IPC + Live-mutation invariant)

### Shipped

- `src/shared/serviceUnderstanding/timeline/types.ts` — `ServiceTimelineVersion`, `ServiceTimelineSummary`, `ListTimelineSegmentsOptions`, `appendTimelineOverrideInputSchema`, `BuildTimelineResult`
- Repository: `getCurrentTimelineVersion`, `listTimelineSegments`, `getTimelineSummary`, `listTimelineOverrides`
- `src/main/ipc/handlers/serviceTimeline.ts` — read/correct IPC (`getCurrent`, `listSegments`, `getSummary`, `listOverrides`, `listConflicts`, `appendOverride`, `regenerate`)
- Preload + `VersaiServiceTimelineApi` in `versaiApi.ts`
- Tests: `serviceTimelineHandlers.test.ts`, `liveMutationInvariant.test.ts`, repository paging/summary test

### Quality gates (Slice C)

- `npx jest tests/unit/serviceUnderstanding/timeline/ tests/unit/ipc/serviceTimelineHandlers.test.ts tests/unit/repositories/serviceTimelineRepository.test.ts` — pass
- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings

## Implementation Review — Slice C (iteration 1)

**Date:** 2026-09-03
**PR:** https://github.com/aoaye/versai-electron/pull/177
**Reviewer:** Bugbot
**Overall:** **PASS** — advisory-only IPC; no Live/Preview mutation paths; paged reads and correction/regenerate wired end-to-end.

## Slice A progress

**Date:** 2026-09-03
**Status:** Complete (pure shared contracts + segmenter; no DB/IPC/main host)

### Shipped

- `src/shared/serviceUnderstanding/timeline/`
  - `types.ts` — segment kinds `PHASE` | `GAP` | `CLOCK_DISCONTINUITY`; linked resources; override/conflict contracts; Zod schemas; `TIMELINE_FEATURE_ID` / `TIMELINE_TASK_ID` / `TIMELINE_CONFIG_VERSION`
  - `policy.ts` — `ServiceTimelinePolicy` defaults (`minGapUs`, `tipOrder: startUs_then_sequence`)
  - `tipResolution.ts` — `resolveServicePhaseTipSequence` via `supersedesEventId` tip chain
  - `segmenter.ts` — `buildServiceTimelineSegments` (ms→µs via `floor(startMs * 1000)`, gap cut without named fill-forward, FACTUAL attach, interrupted close)
  - `index.ts` — re-exports
- `SERVICE_PHASES` imported from `replay/types` (no duplicate enum)
- Tests: `tests/unit/serviceUnderstanding/timeline/segmenter.test.ts` (11 tests)

### Quality gates (Slice A)

- `npx jest tests/unit/serviceUnderstanding/timeline/segmenter.test.ts` — 11 passed
- `npm run typecheck` — 0 errors
- eslint on timeline paths — 0 warnings

### Next

- **Slice B:** persistence + overrides + regenerate + analysis_run envelope
- **Slice C:** paged reads + IPC + Live-mutation invariant; full AC + implementation review

## Implementation Review — Slice A (iteration 1)

**Date:** 2026-09-03
**PR:** https://github.com/aoaye/versai-electron/pull/175
**Reviewers:** [Bugbot](ca9ca734-5566-42ba-985f-caab282ed802), [dimensions](028f93c7-cf47-4f85-a899-a1ab436430be)
**Dimensions:** PASS (with Bugbot residual)
**Bugbot must-fix:** Instant AGENDA/SLIDE displays were open-ended and nested under every later phase — fixed as point intervals (`POINT_DISPLAY_DURATION_US = 1`); regression test added.

## Implementation Review — Slice A (iteration 2)

**Date:** 2026-09-03
**Overall:** **PASS**
**Follow-ups fixed:** skip `AGENDA_ITEM_DISPLAYED` `itemType: song` (SONG\_\* owns songs; avoids duplicates). Bugbot clean.
