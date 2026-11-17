# CLN-04 — Unblock Semantic Scripture Search & gate stubbed AI UI

## Design Review

- **Blast radius:**
  - `src/main/retrieval/retrievalEngine.ts` (`productionSemanticReadiness`: return `'ready'` when `service.getActive()` is present instead of blocking on `packagedGatePassed = false`)
  - `src/renderer/src/components/workspace/SongEditor.tsx` (disable stubbed `structuredGeneration` buttons until a real neural runtime is wired)
- **Edge cases:** Preserve `mlContentionGates.ts` unit test contracts (`mlSerialize.test.ts`) and `speakerDiarizationHost.ts` `no-finalized-recording` contract.

## Completion Summary

- Unblocked semantic scripture search in `src/main/retrieval/retrievalEngine.ts` by returning `'ready'` in `productionSemanticReadiness()` whenever `service.getActive()` is present.
- Disabled the 4 stubbed structured-generation LLM buttons in `src/renderer/src/components/workspace/SongEditor.tsx` with a clear tooltip until a real neural runtime is wired.
- Verified `npm run typecheck`, `tests/unit/retrieval/`, and `tests/unit/transcription/mlSerialize.test.ts`.
