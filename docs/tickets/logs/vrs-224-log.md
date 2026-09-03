# VRS-224 — Extract evidence-linked service facts and notable moments

**Ticket:** VRS-224
**Epic:** 38 — Service Understanding & Reviewed Notes
**Status:** Complete
**Opened:** 2026-09-03
**Completed:** 2026-09-03

## Completion Summary

**Date:** 2026-09-03
**PR:** https://github.com/aoaye/versai-electron/pull/180 (merged)

## Design Review

**Date:** 2026-09-03
**Tree:** workspace `versai-electron` on branch `vrs-224` (from main including VRS-223 / PR #179)
**Blockers:** VRS-130 · VRS-161 · VRS-210 · VRS-218 · VRS-221 · VRS-223 — Complete
**Verdict:** **Proceed — ONE PASS, no slices**

### Blast radius

| Module / area                                                     | Why                                                                  |
| ----------------------------------------------------------------- | -------------------------------------------------------------------- |
| **New** `src/shared/serviceUnderstanding/facts/**`                | Types, policy, displayed/mentions/quotes/decisions, extractor, regen |
| **New** `src/shared/structuredGeneration/tasks/factExtraction.ts` | Optional constrained extraction (default OFF)                        |
| **Extend** taskRegistry + `StructuredTaskId` + parsers/runtime    | Register `fact-extraction`                                           |
| **New** migration `0031_service_facts.sql` + schema               | Versions, occurrences, append-only overrides, conflicts              |
| **New** `src/db/repositories/serviceFactsRepository.ts`           | Build/persist/regenerate/summary                                     |
| **New** `src/main/serviceUnderstanding/serviceFactsHost.ts`       | Post-topic advisory build; AbortController; no live path             |
| **Extend** `serviceEvents.ts` endRun                              | Schedule facts after topic flush                                     |
| **New** IPC `serviceFacts:*` + preload API                        | Operator read/confirm/dismiss/edit_label/regenerate/cancel           |

### Duplication check

- Tip-transcript filter duplicated privately (same as topic repo) — keep private to avoid shared DB coupling.
- Displayed scripture/song materialization mirrors topic’s timeline/event scan but produces fact occurrences with CONFIRMED status and FACTUAL source.
- Does not invent a second timeline or notes summarizer (VRS-225).

### Interface proposal

- `extractFactOccurrences({ timelineSegments, events, tipSegments, parseReference?, policy })` → `FactOccurrence[]`
- `reapplyFactOverrides` for confirm|dismiss|edit_label with stale conflicts
- `fact-extraction` structured task validators reject rewritten quotes / unknown kinds / task-creation fields
- Repository: `buildAndPersistFacts`, `appendOverride`, `regenerate`, cancel via host AbortController
- Main injects `parseScriptureReferenceQuery` for mention resolution

### Edge cases

- No timeline/events → no displayed facts (empty OK)
- Unparseable scripture span → skip or UNRESOLVED; never confident fake refs
- Quote not byte-equal to segment text → reject
- False imperative without decision keywords → no ACTION_ITEM
- Repeated displayed resource same time/id → one occurrence per version
- Stale override after regenerate → conflict
- `structuredExtractionEnabled` default false — deterministic path only
- Never create external tasks/emails; never mutate Live/Preview

### Test plan

- Unit: extractor (displayed vs mention, exact quote, false imperative, UNRESOLVED, display dedupe)
- Unit: regenerator (confirm/dismiss + stale)
- Unit: repository (persist, regenerate new version, no duplicate displayed within version)
- Unit: IPC auth + happy path
- Unit: Live-mutation invariant
- Unit: SG validator quote conservation / unknown kinds

### Explicit non-goals

- Summarizing facts as notes (VRS-225)
- External tasks/emails/notifications
- Live provisional processing
- Controlling Preview/Live
- Slicing this ticket

## Implementation Progress

**Date:** 2026-09-03

Implemented shared extractor, persistence, host, IPC, structured task, and tests in one pass.

Quality gates:

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- Jest VRS-224 suites — 6 suites / 23 tests passed
- Structured generation suite still green with `fact-extraction` registered (default OFF, not decision-gated)

## Intentional scope cuts

- Structured extraction host call path not wired when `structuredExtractionEnabled` is false (default); validators covered without models.
- No UI / review workspace (VRS-226).
- No note synthesis (VRS-225).
- No speaker attribution.
- Live provisional remains hard-disabled until VRS-227.

## Implementation Review — iteration 1

**Date:** 2026-09-03
**Reviewer:** Bugbot
**Overall:** **CHANGES_REQUIRED** → fixed

### Findings fixed

1. Scripture candidate regex required Title Case → case-insensitive scan for ASR lowercase/ALL CAPS.
2. Displayed↔mention dedupe compared agenda `itemId` to parser `bookId` → parse displayed titles into `canonicalIds`/`book:` notes and match on canonical ids, book notes, or normalized labels.
