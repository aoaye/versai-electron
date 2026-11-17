### CLN-04 — Unblock Semantic Scripture Search & gate stubbed AI UI

**Epic:** Consolidation & Clean-up (Wave 1)
**Status:** Not started
**Blocked by:** None
**Blocks:** CLN-13

### Background

1. `RetrievalEngine` (`src/main/retrieval/retrievalEngine.ts:199-206`) gates semantic search on `isSemanticEnrichmentAllowedForMlContention()`, which reads `packagedGatePassed = false` (`src/shared/transcription/mlContentionGates.ts:26`). Because `setPackagedMlContentionGatePassed(true)` is never called in `src/`, semantic scripture search is disabled 100% of the time on both manual and live surfaces.
2. `SongEditor.tsx:665-718` exposes 4 AI buttons backed by `UnavailableStructuredGenerationRuntime`, a fake ~100-byte model installer, and a `deterministic-parser` that collapses songs to 1 slide or fails task approval (`invalid_request`).
3. `SpeakerDiarizationHost` (`speakerDiarizationHost.ts:114-121`) requires a finalized WAV file even though `manualBaselineAdapter.ts` never reads audio.

### Proposal

- Gate semantic enrichment on live ASR contention diagnostics rather than an uninitialized `false` latch.
- Hide or disable `SongEditor` structured-generation buttons backed by stubs (or route anomaly/taxonomy checks directly to deterministic scanners).
- Remove the artificial finalized-WAV requirement for manual speaker turn labeling.

### Acceptance criteria

- [ ] Manual and live semantic scripture search run when a retrieval model is activated.
- [ ] `SongEditor` no longer exposes broken/destructive stubbed LLM actions.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit tests pass.
