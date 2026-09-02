## Design Review

**Date:** 2026-09-02  
**Verdict:** Proceed

### Blast radius

| Area     | Files                                                                             |
| -------- | --------------------------------------------------------------------------------- |
| Shared   | `retrievalProfile.ts`, `semanticReadiness.ts`, live suggestion types              |
| Main     | `retrievalEngine.ts`, `modelManifest.ts`                                          |
| Renderer | `liveSuggestionStore.ts`, `LiveDiagnosticsPanel.tsx`, optionally scripture banner |
| Gates    | `scripts/live-scripture-benchmark/semantic-readiness-gates.v1.json`               |
| Tests    | fusion/engine tests, readiness gates test, manifest provenance                    |

### Interface proposal

- Extend `partial` with `semanticOutcome` (keep `semantic: boolean` for compat)
- `SemanticReadiness` / `SemanticOutcome` shared types + mapper from model/index status
- Engine: skip semantic wait when unavailable; distinguish timeout vs error vs null
- Manifest: replace all-zero placeholder hashes with deterministic provisional provenance digests (CDN still provisional; gates document packaging expectations)
- Late duplex enrichment deferred if timeboxed — generation discard already covers stale whole responses

### Test plan

Unavailable returns immediately with outcome; timeout vs failed vs included; lexical preserved; gates reject zero hashes; diagnostics expose outcome.
