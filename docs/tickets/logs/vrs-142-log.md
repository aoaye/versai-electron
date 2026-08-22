# VRS-142 — Utterance assembly and adaptive search triggering

**Ticket:** VRS-142
**Epic:** 29 — Live Scripture Suggestions
**Status:** Complete
**Opened:** 2026-08-22

## Design Review

**Date:** 2026-08-22
**Tree:** `vrs-142`
**Verdict:** **Proceed**

### Blast radius

| Module                                             | Why                           |
| -------------------------------------------------- | ----------------------------- |
| `src/shared/liveSuggestions/utteranceAssembler.ts` | New adaptive trigger engine   |
| `src/shared/liveSuggestions/types.ts`              | `SearchTrigger` payloads      |
| `src/renderer/src/stores/liveSuggestionStore.ts`   | Consumes stabilizer snapshots |
| `src/renderer/src/hooks/useLiveSuggestions.ts`     | Wires stabilizer → assembler  |

### Test plan

Unit tests for fast/slow pause EMA, throttle, and max-interval triggers in `tests/unit/liveSuggestions/utteranceAssembler.test.ts`.

**Verdict:** Proceed.

## Implementation review — iteration 1

**Date:** 2026-08-22
**Verdict:** **PASS** (with Epic 29 PR)

Quality gates: `npm run typecheck`, `npm run lint`, `npm test` all pass on branch `vrs-142`.

## Completion summary

**Date:** 2026-08-22

Shipped `UtteranceAssembler` with injectable clock, EMA pause estimation, throttle, and max-interval fallback. `useLiveSuggestions` feeds stabilized transcript snapshots into `liveSuggestionStore.ingestSnapshot`, which emits throttled `SearchTrigger` payloads. Unit tests cover fast vs slow speakers, throttle, and max-interval behaviour.
