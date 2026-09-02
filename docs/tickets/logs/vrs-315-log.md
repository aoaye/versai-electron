## Design Review

**Date:** 2026-09-02  
**Verdict:** Proceed

### Blast radius

| Area      | Files                                                                                                 |
| --------- | ----------------------------------------------------------------------------------------------------- |
| Shared    | `liveSuggestions/types.ts`, `liveSuggestions/utteranceAssembler.ts`, optional `boundedQueryWindow.ts` |
| Tests     | `utteranceAssembler.test.ts`                                                                          |
| Consumers | `liveSuggestionStore.ts` (reads `queryText` only; window meta extended)                               |

### Interface proposal

- Extend `UtteranceAssemblerConfig` with `maxQueryWords`, `maxQueryChars`, `maxQueryAgeMs`
- Extend `SearchTriggerWindowMeta` with origin offsets, bounded lengths, age, `truncationReason`
- Track `queryOriginCommittedLength` + `utteranceStartedMs`; reset on `reset()`, non-append revision, and after pause triggers
- Build `queryText` from recent committed slice + provisional, capped by words/chars

### Test plan

Revision rollback, service reset, hour-long monologue, stale-text isolation, existing throttle/pause/max-interval cases.

## Implementation review

**Date:** 2026-09-02  
**Verdict:** PASS (quality gates)

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 1916 passed

## Completion summary

Bounded live scripture retrieval queries to recent committed + provisional text (48 words / 400 chars default) via `boundedQueryWindow.ts` and extended `UtteranceAssembler`.

**Shared:** `SearchTrigger.window` now carries origin offsets, bounded lengths, age, and `truncationReason`; query origin resets on service reset, non-append revisions, pause boundaries, and max-age expiry.

**Tests:** hour-long monologue, reset isolation, revision rewrite, and bounded-window unit coverage.

**Next on Epic 50 path:** VRS-314 and VRS-322 (parallel), then VRS-316/VRS-323, then VRS-317 → VRS-216.
