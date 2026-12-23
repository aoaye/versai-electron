# VRS-430

## Design Review

Independent design reviewer approved one ticket. Preserve chapter provenance from referenceParser.ts:75–85 through retrievalEngine.ts:414–419 and RetrievalSearchResult. The retrieval handler, preload and versaiApi forward the shared response. Manual scriptureStore remains unchanged. Delay before liveSuggestionStore.ts:241 tracker ingestion and reuse the existing hold, automation and Recent path. Keep one original deadline across repeated partials, guard delayed IPC, newer citations, reset, capture stop and unmount. Extend utteranceAssembler.ts:70–93,310 for short chapters and split continuations. Its other consumers include replay/pipeline and spoken reference tests. App.tsx:214 owns useLiveSuggestions. Exercise parser provenance and explicit verse one, fake-clock store integration at 2999/3000 ms, replacement, cancellation, lifecycle and Recent. Two independent implementation reviews including security required for the shared response.

## Implementation Review 1 — CHANGES_REQUIRED

Two independent reviewers including security at c1bc2349. UX, correctness, edge cases, testing and architecture required changes. Performance and consistency passed. Typecheck and lint passed (four existing warnings), 3,614 Jest tests passed and one skipped. Independent probes identified lost spoken-number continuations, numbered-book alias rescanning, repeated mentions, adjacent range fusion, missing fallback metadata in mixed results, ASR restarts and worship pause. Also guard malformed metadata and translation changes during hydration.

Extended the production parser and pre-fusion cleanup, reused the existing stabilized IPC broadcast on pause and added lifecycle, real ordinal and delayed response regressions. The existing card hold and Recent rules apply after promotion.

## Implementation Review 2 — CHANGES_REQUIRED

Two fresh reviewers including security at bca76cbc. UX, correctness, performance, edge cases, testing and architecture required changes. Consistency passed. Typecheck and lint passed (four existing warnings), 3,620 tests passed and one skipped. Production probes found that a previous verse marker could eclipse the latest chapter, spoken ordinals were missed and unpunctuated preceding speech could exceed the IPC limit. Adjacent chapter starts could fuse into the preceding explicit verse. Queued utility hypotheses could arrive during worship pause.

Bound the prefix before segmentation, retain the last book and chapter including spoken ordinals, isolate inferred candidates during expansion and guard paused hypothesis delivery. Added regressions to assembler, retrieval and IPC tests.

## Implementation Review 3 — PASS

Both fresh reviewers including security passed all dimensions at dd7e1e81. UX and correctness PASS (liveSuggestionStore.ts 241–296, 980–1012 and retrievalEngine.ts 414–441, 503–518, 602–620). Edge cases PASS (useLiveSuggestions.ts 21–52, transcriptionHost.ts 147–154 and 264–267). Performance PASS (one timer, bounded prefix at utteranceAssembler.ts 336–344). Architecture and consistency PASS (retrievalProfile.ts 64, unchanged preload privileges, shared book names, existing promotion). Testing PASS. Typecheck and lint exited zero with four unrelated warnings. Jest passed 3,626 tests in 556 suites, one skipped.

Regression evidence includes “holds Psalm 23 until the original deadline across partial and final, then uses normal Recent expiry”, “anchors split %s and cancels before a slow verse response”, “supersedes Romans 8 with Ephesians 6:10 after a second”, “drops the pending chapter on %s and does not replay the stopped snapshot” and “marks only inferred live chapter starts with the installed alias parser”.

## Completion summary

A single pending deadline defers inferred verse one for three seconds before normal hydration and promotion. Explicit verses stay immediate. Recent receives promoted cards on displacement or hold expiry. The test inputs use simulated transcript events. No physical microphone test was run.

Follow up on spoken continuations above fifty (Psalm 119 followed by “verse sixty”), and assess retaining pinned history on transient ASR reconnects.
