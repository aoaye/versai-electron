# VRS-430

## Design Review

Independent design reviewer approved one ticket. Preserve chapter provenance from referenceParser.ts:75–85 through retrievalEngine.ts:414–419 and RetrievalSearchResult. The retrieval handler, preload and versaiApi forward the shared response. Manual scriptureStore remains unchanged. Delay before liveSuggestionStore.ts:241 tracker ingestion and reuse the existing hold, automation and Recent path. Keep one original deadline across repeated partials, guard delayed IPC, newer citations, reset, capture stop and unmount. Extend utteranceAssembler.ts:70–93,310 for short chapters and split continuations. Its other consumers include replay/pipeline and spoken reference tests. App.tsx:214 owns useLiveSuggestions. Exercise parser provenance and explicit verse one, fake-clock store integration at 2999/3000 ms, replacement, cancellation, lifecycle and Recent. Two independent implementation reviews including security required for the shared response.

## Implementation Review 1 — CHANGES_REQUIRED

Two independent reviewers including security at c1bc2349. UX, correctness, edge cases, testing and architecture required changes. Performance and consistency passed. Typecheck and lint passed (four existing warnings), 3,614 Jest tests passed and one skipped. Independent probes identified lost spoken-number continuations, numbered-book alias rescanning, repeated mentions, adjacent range fusion, missing fallback metadata in mixed results, ASR restarts and worship pause. Also guard malformed metadata and translation changes during hydration.

Extended the production parser and pre-fusion cleanup, reused the existing stabilized IPC broadcast on pause and added lifecycle, real ordinal and delayed response regressions. The existing card hold and Recent rules apply after promotion.
