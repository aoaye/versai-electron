# VRS-222 — Align planned and actual service structure

**Ticket:** VRS-222
**Epic:** 38 — Service Understanding & Reviewed Notes
**Status:** Complete
**Opened:** 2026-09-03
**Completed:** 2026-09-03

## Completion Summary

**Date:** 2026-09-03
**PR:** https://github.com/aoaye/versai-electron/pull/178 (merged)

Shipped versioned plan↔actual alignment in one pass (no slices):

- Shared `plan-actual-alignment-v1` module: contracts/Zod, deterministic greedy aligner (stable ID → unique title+type with abstention → skip/repeat/add → reorder → duration), override reapply.
- Immutable `service_plan_snapshots` captured at `startRun` (renderer passes active project items); later plan edits cannot overwrite.
- Persistence: alignment versions/pairs, append-only confirm|unlink|remap overrides, conflict records; retention-gated `analysis_runs`.
- Post-timeline build on `endRun` via `planActualAlignmentHost`; event fallback when timeline has no linked resources.
- Operator IPC `servicePlanAlignment:*` + preload API; Live-mutation invariant covered.

**Issues resolved:** (1) Timeline empty of linked resources under short GAP coverage → fall back to FACTUAL events. (2) Timeline song `resourceId` is agenda `itemId` while plan may store `librarySongId` → stable-ID match also accepts plan item id. (3) Multi-segment linkedResource duplicates → dedupe on flatten. (4) Undefined project `items` on Live start → treat as empty snapshot (recordingFallback).

**Unblocks:** VRS-225 / VRS-226 / VRS-227 / VRS-287.

## Design Review

**Date:** 2026-09-03
**Tree:** workspace `versai-electron` on branch `vrs-222` (from latest main including VRS-221)
**Blockers:** VRS-218 Complete · VRS-221 Complete
**Verdict:** **Proceed — ONE PASS, no slices**

### Blast radius

| Module / area                                                         | Why                                                                        |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| **New** `src/shared/serviceUnderstanding/planActual/**`               | Contracts, deterministic aligner, duration derivation, override reapply    |
| **New** migration `0029_plan_actual_alignment.sql` + schema           | Plan snapshots, alignment versions/pairs, append-only overrides, conflicts |
| **New** `src/db/repositories/planActualAlignmentRepository.ts`        | Snapshot capture, build/persist, regenerate, summaries                     |
| **New** `src/main/serviceUnderstanding/planActualAlignmentHost.ts`    | Post-timeline advisory build on endRun; retention-gated analysis_runs      |
| **Extend** `StartServiceRunInput` + `serviceEventRepository.startRun` | Capture immutable plan snapshot at run start                               |
| **Extend** renderer start paths                                       | Pass active project items as snapshot                                      |
| **New** IPC `servicePlanAlignment:*` + preload API                    | Operator read/correct/regenerate only                                      |

### Duplication check

- Reuses timeline `linkedResources` as actual occurrences; does not re-segment events.
- Extends ReplayPlanItem spirit with position/linkedResourceId/kind/duration — does not fork a second plan model in Live.
- Override/conflict/version envelope mirrors timeline persistence idiom without sharing tables.

### Interface proposal

- `alignPlanToActual({ planItems, occurrences, policy })` → `AlignmentPair[]`
- `deriveDurationObservation` for SHORTER/LONGER when both durations known
- `reapplyAlignmentOverrides` for confirm|unlink|remap with conflicts
- Repository: `capturePlanSnapshot`, `buildAndPersistAlignment`, `appendAlignmentOverride`, `regenerateAlignment`

### Edge cases

- No plan / empty snapshot → actual-only ADDED pairs
- Duplicate title+type among remaining actuals → UNRESOLVED abstention
- Missing planned duration → never invent; keep MATCHED/REORDERED
- Stale override targets after regenerate → conflicts
- Timeline absent or empty of linked resources → FACTUAL event derivation

### Test plan

- Unit: aligner (stable ID, duplicate-title, skip/repeat/add/reorder, no-plan, shorter/longer)
- Unit: repository (immutable snapshot, build, override+regenerate conflicts)
- Unit: IPC auth + happy path
- Unit: Live-mutation invariant (static forbid Live/Preview imports)

### Explicit non-goals

- Mutating plan rows or timeline/events
- Controlling Live/Preview
- Inventing planned durations
- Slicing this ticket

## Implementation Progress

**Date:** 2026-09-03

Implemented shared aligner, persistence, host, IPC, renderer snapshot wiring, and tests in one pass. Quality gates: typecheck, lint (0 warnings), unit tests passing.

## Implementation Review — iteration 1

**Date:** 2026-09-03
**PR:** https://github.com/aoaye/versai-electron/pull/178
**Reviewers:** Bugbot, dimensions (independent)
**Overall:** **CHANGES_REQUIRED** → fixed

### Findings fixed

1. Timeline flatten duplicated the same linked resource across overlapping phase segments → dedupe by `(kind, resourceId, startServiceUs)` in `flattenOccurrencesFromTimelineSegments`.
2. `projectItemsToPlanSnapshot` crashed when `items` was undefined (recording Live start / `recordingFallback.test.ts`) → coerce to `[]`.
3. Missing remap/confirm/unlink unit coverage → `regenerator.test.ts` added.
4. Timeline-only occurrence load skipped media/other agenda actuals → merge FACTUAL event occurrences that timeline did not attach.
