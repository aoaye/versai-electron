# VRS-433

## Design Review

design433 identified three independently large responsibilities. Deliver the VRS-433 local scoped graph and contextual Service Review sidebar including time jumps first. VRS-464 owns temporal habits, learned patterns and advisory live hints. VRS-463 owns destructive People management. Epic 46 extends the same local graph. No duplicate graph or speaker identity store.

Implement 0045 UUID adjacency with profile-local scope, per-run atomic projection, invalidation and deletion handling. Reuse typed service events, current topics, reviewed identities and archive privacy. Defer backfill during Live with shouldYieldArchiveIngest. Keep contextual hits distinct from chunk results because retained services can lack indexed chunks. Combine them in the existing debounced archive sidebar through a bounded operator-only serviceArchive.contextMatches call. Wait for the selected detail and use the existing clock and seek function. Guard against stale and missing audio. Test privacy, correction, hierarchy, multi-term search, traversal speed, compact and default UI and actual Electron playback. Require typecheck, lint, build, Jest, two fresh reviews including security and green CI.

## Implementation evidence

SQLite migration 0045 queues existing archives and invalidates per source write. The graph uses a profile-local workspace, campus and room. Only authorized ended SAVE_LOCAL records enter the graph. The outbox holds opaque scoped projection references only. The bounded extractor reads up to 1024 display and song events, 2048 scripture references, 512 topic rows and 4096 speaker turns. With more than 2048 assignments, speaker projection abstains to avoid reviving superseded links. Links represent the first known position per person. Search is service-level co-occurrence, without attribution. A 250-service seeded traversal returned the compound match in about 2 ms median locally. A negative test caught chapter versus verse number confusion. Guard canonical references before returning matches.

The first desktop run showed an obsolete aria-selected assertion after changing the listbox to a group of service buttons with separate sibling Jump actions. Assert aria-pressed on the service button. Compact layout requires opening Past services before search. The revised desktop probe verified 12.345 s, index invalidation and original audio after restart. Screenshots revealed unrelated browse rows and internal export metadata in snippets. The sidebar now requires lexical or entity evidence for chunk matches, alongside graph hits, with operator-facing source labels for technical records. The existing archive vector path uses hash embeddings and is unsuitable for establishing a standalone match.

## Implementation review 1 — CHANGES_REQUIRED

first433ux and first433sec independently reproduced missing aliases and high-frequency terms hiding the relevant service. Reuse bookResolver and parseReference from ingestion, index typed book/chapter/verse keys, intersect at service level in SQL before applying the 100-service limit. Added seeded alias, punctuation, numbered book and 5000-verse regression coverage. Median of 31 compound queries on 250 services was 1.45 ms locally. Earlier revision passed typecheck, lint, build, 260 focused tests and nine Linux workflows including the recorded seek. Repeat on the adjusted code.

## Implementation review 2 — CHANGES_REQUIRED

second433ux and second433sec reproduced missing song titles resembling book names, scripture ranges and omitted services under active filters. Add same-node literal alternatives alongside typed references and intersect ranges. Pass local series/type/date filters before the SQL result limit. Tests cover a selected older service among 251 and titled songs. Nine X11 cases and 262 focused tests passed before these changes. Full suite exposed backup restore rejecting the new database triggers. Keep trusted_schema disabled, compare the complete trigger and view definitions against a clean migrated in-memory database before and after migration, and test altered, extra and missing definitions. Start the projection worker only at actual app startup with a will-quit disposer, since tests registering IPC otherwise leaked timers. All 22 focused backup, graph and privileged handler tests passed.

## Implementation review 3 — CHANGES_REQUIRED

third433sec and third433ux found compound reference parsing differences and a missing warning for text search failure. Route addresses through the exact ingestion reader, preserve separators and translated labels, group scripture jumps at an identical service time, and retain available contextual results with a partial-search warning. All 49 focused graph and workspace tests passed. The previous revision passed typecheck, lint, build, 272 focused tests and nine Linux workflows. Additional independent reviews are explicitly authorized for the queue.

## Implementation review 4 — CHANGES_REQUIRED

fourth433sec passed all seven dimensions. fourth433ux found that repeated evidence outside trim could obscure an in-range match and compact or ordinal references could be missed. Resolve with the shared splitBookAndNumbers normalizer and prefer the earliest in-range evidence, preserving all timed speaker links so trim remains editable without rebuilding. The existing per-run turn bound applies. All 13 graph tests passed including re-trim and compact/ordinal round trips. Previous revision passed 4242 Jest tests with one integration skip, 274 focused tests, typecheck, lint, build and nine desktop workflows.

## Implementation review 5 — CHANGES_REQUIRED

fifth433sec and fifth433ux found a 92 ms repeated-turn query, fragmented full names, mixed alphanumeric titles and inaccessible repeats after a late recording start. Use the covering evidence index to reduce targets before ranking by distinct term coverage. Read later times only for winning entities. The review clock skips unavailable repeats and explains a later jump. Normalize letter-digit boundaries at ingestion too. 59 focused tests passed. A 31-query median on 250 services with 100 synthetic speaking turns each and three overlapping names measured 5.45 ms locally including 100 results and their repeats. Prior revision passed 4243 Jest tests with one skip, 275 focused, build, typecheck, lint and nine X11 workflows.

## Implementation review 6 — PASS

six433ux and six433sec independently passed UX, correctness, edge cases, performance, testing, architecture and consistency at 52cfea50. ArchiveServiceList and service-trim cover compact Jump, exact 12.345 s and removal after correction. Graph tests cover ancestry, 25,000 turns (5.69 ms median), withdrawn visibility and deletion. Handler and backup tests verify operator frame and exact executable schema definitions. Typecheck, lint (two unrelated warnings), production build, 280 focused tests, 4248 Jest tests with one skip and nine X11 desktop workflows passed.

## Completion summary

Service Review now searches retained series, linked people, scripture, songs and topics and jumps to timed evidence. Results represent each term. Search a specific verse if the representative verse predates recording and a different verse is needed. The repeated identical 20-verse stress case across all 250 services took 16–22 ms, above the typical target. Learned patterns and people management follow separately in VRS-464 and VRS-463.
