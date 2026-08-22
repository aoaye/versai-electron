# VRS-143 — Wire live retrieval through shared engine

**Ticket:** VRS-143 | **Epic:** 29 | **Status:** Complete

## Design Review

**Date:** 2026-08-22 | **Verdict:** Proceed

Live triggers call `window.api.retrieval.search` with `surface: 'live'` and generation-based stale cancellation in `liveSuggestionStore`. Integration test in `liveSuggestionStore.test.ts`.

## Completion summary

**Date:** 2026-08-22

`runLiveSearch` uses the shared retrieval IPC with the live profile, hydrates canonical refs, and feeds `SuggestionTracker`. In-flight searches are cancelled via `searchGeneration`; accept also bumps the generation. Tests assert live surface and stale-result drop.
