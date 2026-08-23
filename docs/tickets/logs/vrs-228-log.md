# VRS-228 — Expand live diagnostics to full pipeline visibility

**Ticket:** VRS-228 | **Epic:** 29 | **Status:** Complete

## Design Review

**Date:** 2026-08-23 | **Tree:** `vrs-228` from `origin/main` at `24d3596`
**Verdict:** Proceed as scoped.

### Blast radius

| Module                                                             | Change                                       |
| ------------------------------------------------------------------ | -------------------------------------------- |
| `src/shared/retrieval/fusion.ts`                                   | `RetrievalFusionDebug`, `buildFusionDebug()` |
| `src/shared/retrieval/retrievalProfile.ts`                         | optional `fusionDebug` on result             |
| `src/main/retrieval/retrievalEngine.ts`                            | populate debug when `includeFusionDebug`     |
| `src/main/ipc/handlers/retrieval.ts`                               | IPC option passthrough                       |
| `src/shared/ipc/versaiApi.ts`, preload                             | `includeFusionDebug` on search               |
| `src/shared/liveSuggestions/types.ts`                              | expanded diagnostics snapshot                |
| `src/renderer/src/stores/liveSuggestionStore.ts`                   | merge runtime + fusion debug                 |
| **New** `src/renderer/src/hooks/useLiveDiagnosticsFeed.ts`         | poll/subscribe while enabled                 |
| `src/renderer/src/components/suggestions/LiveDiagnosticsPanel.tsx` | collapsible sections                         |
| `src/renderer/src/App.tsx` or `OutputPreviewColumn`                | mount feed hook                              |
| Tests                                                              | fusion debug, store, panel                   |

### Duplication check

Reuse existing IPC (`audio:get-stats`, `audio:get-vad-snapshot`, transcription events). Do not add a
parallel instrumentation path. Fusion debug is computed from the same `SourceHit[]` already built in
`retrievalEngine.search`.

### Edge cases

- Diagnostics off mid-poll: hook cleanup clears intervals and unsubscribes.
- Search without fusion flag: panel shows last fusion from prior search or empty section.
- Semantic timeout: `semanticPartial` already surfaced; debug lists semantic hits as empty when timed out.

### Test plan

- Unit: `buildFusionDebug` RRF contributions per source/verse.
- Unit: `retrievalEngine` returns identical candidate order with/without debug flag.
- Unit: `useLiveDiagnosticsFeed` cleans up listeners (mock timers/IPC).
- Component: panel renders section labels when snapshot populated.

### Export JSON schema (v2)

```json
{
  "schemaVersion": 2,
  "atMs": 0,
  "lastTrigger": { "id": "", "queryText": "", "atMs": 0, "reason": "pause", "window": {} },
  "triggers": [],
  "lastSearchMs": 0,
  "lastCandidateCount": 0,
  "tracker": { "cards": [], "trackerByRef": {} },
  "retrievalPartialSemantic": false,
  "audio": {
    "droppedFrames": 0,
    "queueLength": 0,
    "queueCapacity": 0,
    "levelRms": 0,
    "consumerPaused": false
  },
  "vad": {
    "enabled": true,
    "inSpeech": false,
    "audioTimeMs": 0,
    "recentEvents": []
  },
  "transcription": {
    "lastHypothesis": null,
    "displayCommitted": "",
    "displayProvisional": "",
    "retrievalCommitted": ""
  },
  "lastFusion": {
    "rrfK": 60,
    "referenceHits": [],
    "lexicalHits": [],
    "semanticHits": [],
    "fused": []
  },
  "lastCandidates": []
}
```

## Completion summary

**Date:** 2026-08-23

Expanded `LiveDiagnosticsPanel` with collapsible Audio, VAD, Transcription, Triggers, Fusion, and
Tracker sections. Added `useLiveDiagnosticsFeed` to poll audio/VAD IPC and subscribe to raw hypotheses
while diagnostics are enabled. `retrieval.search` accepts `includeFusionDebug` and returns
`buildFusionDebug()` output without changing ranked candidates. Live search requests fusion debug only
when `liveSuggestionDiagnosticsEnabled` is on. Quality gates: typecheck, lint, and 1025 tests pass.
