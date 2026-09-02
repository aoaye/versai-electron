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
