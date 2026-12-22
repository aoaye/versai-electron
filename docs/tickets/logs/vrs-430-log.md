# VRS-430

## Design Review

Independent design reviewer approved one ticket. Preserve chapter provenance from referenceParser.ts:75–85 through retrievalEngine.ts:414–419 and RetrievalSearchResult. The retrieval handler, preload and versaiApi forward the shared response. Manual scriptureStore remains unchanged. Delay before liveSuggestionStore.ts:241 tracker ingestion and reuse the existing hold, automation and Recent path. Keep one original deadline across repeated partials, guard delayed IPC, newer citations, reset, capture stop and unmount. Extend utteranceAssembler.ts:70–93,310 for short chapters and split continuations. Its other consumers include replay/pipeline and spoken reference tests. App.tsx:214 owns useLiveSuggestions. Exercise parser provenance and explicit verse one, fake-clock store integration at 2999/3000 ms, replacement, cancellation, lifecycle and Recent. Two independent implementation reviews including security required for the shared response.
