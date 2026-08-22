# VRS-148 — Live diagnostics panel

**Ticket:** VRS-148 | **Epic:** 29 | **Status:** Complete

## Design Review

**Date:** 2026-08-22 | **Verdict:** Proceed

Read-only panel mirroring `liveSuggestionStore.diagnostics`; off by default via `liveSuggestionDiagnosticsEnabled`.

## Completion summary

**Date:** 2026-08-22

`LiveDiagnosticsPanel` renders when audio capture and diagnostics toggle are enabled. Shows last trigger, candidate count, partial semantic flag, tracker ref states. Export JSON button downloads diagnostics snapshot. Panel hidden when capture disabled (no extra listeners).

### Export JSON schema (v1)

```json
{
  "atMs": 0,
  "lastTrigger": { "id": "", "queryText": "", "atMs": 0, "reason": "pause", "window": {} },
  "triggers": [],
  "lastSearchMs": 0,
  "lastCandidateCount": 0,
  "tracker": { "cards": [], "trackerByRef": {} },
  "retrievalPartialSemantic": false
}
```
