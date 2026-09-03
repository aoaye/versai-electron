# VRS-223 — Detect evidence-linked sermon topics

**Ticket:** VRS-223
**Epic:** 38 — Service Understanding & Reviewed Notes
**Status:** Complete
**Opened:** 2026-09-03
**Completed:** 2026-09-03

## Completion Summary

**Date:** 2026-09-03
**PR:** https://github.com/aoaye/versai-electron/pull/179 (merged)

Shipped evidence-linked sermon topic detection in one pass (no slices):

- Shared `topic-detector-v1` module: closed sermon taxonomy + `UNCLASSIFIED`, spoken-teaching windowing (`SERMON`/`MINISTRY`), keyword/repetition (+ optional embedding cohesion) detector, override reapply (relabel|split|merge|dismiss).
- Optional VRS-210 `topic-consolidation` task with validators rejecting unknown ids and identity/doctrine fields; `structuredConsolidationEnabled` defaults **false**.
- Persistence: migration `0030_topic_detection.sql`, versioned occurrences, append-only overrides, conflicts; retention-gated `analysis_runs`.
- Host schedules after plan-actual on `endRun` with AbortController cancel; `liveProvisionalEnabled = false` hard-coded.
- Operator IPC `serviceTopicDetection:*` + preload API; Live-mutation invariant covered.
- Harness adapter `topic-detector-v1` + expanded synthetic corpus for keyword-recoverable grace/faith/revisit topics.

**Issues resolved:** (1) Incidental single-keyword mentions classified confidently → require `minKeywordHits` + min text length. (2) Repository tests used wall-clock endRun (~13ms) so SERMON phase ended before transcript windows → inject monotonic `setServiceClockPerfNow`. (3) Capability-gate BLOCKED when topic-consolidation listed in deterministicFallback without fixtures → keep task registered but not decision-gated. (4) Regenerated checked-in synthetic corpus fixture bytes.

**Unblocks:** VRS-224 / VRS-225 / VRS-226 / VRS-227.

## Design Review

**Date:** 2026-09-03
**Tree:** workspace `versai-electron` on branch `vrs-223` (from main including VRS-222 / PR #178)
**Blockers:** VRS-127 · VRS-138 · VRS-210 · VRS-218 · VRS-219 · VRS-220 — Complete
**Verdict:** **Proceed — ONE PASS, no slices**

### Blast radius

| Module / area                                                         | Why                                                                 |
| --------------------------------------------------------------------- | ------------------------------------------------------------------- |
| **New** `src/shared/serviceUnderstanding/topic/**`                    | Taxonomy, windowing, signals, detector, override reapply            |
| **New** `src/shared/structuredGeneration/tasks/topicConsolidation.ts` | Constrained optional consolidation (default OFF)                    |
| **Extend** taskRegistry + `StructuredTaskId`                          | Register `topic-consolidation`                                      |
| **New** migration `0030_topic_detection.sql` + schema                 | Versions, occurrences, append-only overrides, conflicts             |
| **New** `src/db/repositories/topicDetectionRepository.ts`             | Build/persist/regenerate/summary                                    |
| **New** `src/main/serviceUnderstanding/topicDetectionHost.ts`         | Post-alignment advisory build; AbortController cancel; no live path |
| **Extend** `serviceEvents.ts` endRun                                  | Schedule topics after plan-actual flush                             |
| **New** IPC `serviceTopicDetection:*` + preload API                   | Operator read/correct/regenerate/cancel only                        |
| **Optional** harness `topic-detector-v1` + synthetic fixture          | Keyword-recoverable topics for VRS-219 scoring                      |

### Duplication check

- Cosine similarity adapted into shared topic signals (same math as phase `cosineSimilarity01`); no Transformers.js in shared.
- Override/conflict/version envelope mirrors timeline + plan-actual persistence without sharing tables.
- Does not fork a second transcript or timeline model.

### Interface proposal

- `detectTopicOccurrences({ phaseSegments, transcriptSegments, scriptureOccurrences?, vectorsByWindowIndex?, policy })` → `TopicOccurrence[]`
- `reapplyTopicOverrides` for relabel|split|merge|dismiss with conflicts
- `topicConsolidation` structured task validators reject unknown ids / identity / doctrine fields
- Repository: `buildAndPersistTopics`, `appendOverride`, `regenerate`, `cancel` via host AbortController

### Edge cases

- No SERMON/MINISTRY phases → empty result (not failure)
- Incidental keyword without duration/text → abstain (skip)
- Ambiguous multi-taxonomy tie → UNCLASSIFIED when enough text
- Revisit after gap → new occurrence, same taxonomyId, relatedOccurrenceIds
- Embedding failure → keyword/repetition path only
- Stale override targets after regenerate → conflicts
- Live provisional path hard-disabled (`liveProvisionalEnabled = false`)

### Test plan

- Unit: detector (multi-topic, revisit, abstain/UNCLASSIFIED, scripture evidence, no invention)
- Unit: regenerator (relabel/split/merge/dismiss + stale conflicts)
- Unit: repository (persist, override regen)
- Unit: IPC auth + happy path + cancel
- Unit: Live-mutation invariant (forbid Live/Preview; assert no live provisional)
- Unit: structured task validator rejects unknown id

### Explicit non-goals

- Live provisional processing (VRS-227)
- Free-form SLM labels / doctrine / identity inference
- Controlling Preview/Live
- Slicing this ticket

## Implementation Progress

**Date:** 2026-09-03

Implemented shared detector, persistence, host, IPC, harness adapter, and tests in one pass. Quality gates: typecheck, lint (0 warnings), full unit suite green.

## Implementation Review — iteration 1

**Date:** 2026-09-03
**PR:** https://github.com/aoaye/versai-electron/pull/179
**Reviewer:** Bugbot
**Overall:** **CHANGES_REQUIRED** → fixed → ready for CI

### Findings fixed

1. IPC regenerate omitted embedding resolver → `regenerateTopicsForRun` uses same `resolveVectors` as endRun.
2. Cancel did not cover IPC regenerate → regenerate registers on the host AbortController map.

### Evidence

- Detector/regenerator/repository/IPC/live-invariant/consolidation validator tests added and passing.
- `liveProvisionalEnabled === false` asserted.
- Every occurrence cites `evidenceSegmentIds`; taxonomy constrained to allowlist + UNCLASSIFIED.
