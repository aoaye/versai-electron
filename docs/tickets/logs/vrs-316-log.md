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

## Implementation review

**Date:** 2026-09-02  
**Verdict:** PASS (quality gates)

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 1943 passed

## Completion summary

Made live semantic retrieval observable and non-blocking when the index is unavailable.

**Shared:** `semanticReadiness.ts` + `semanticOutcome` on search `partial`; diagnostics expose outcome.

**Engine:** Skip semantic wait when readiness ≠ ready; distinguish `timed_out` / `unavailable` / `failed` / `included` while always returning reference/lexical fusion.

**Manifest:** Replaced all-zero placeholder SHA digests with deterministic provisional provenance hashes; validateManifest rejects all-zero.

**Gates:** `scripts/live-scripture-benchmark/semantic-readiness-gates.v1.json` freezes supported model×dimension×platform combos and fallback policy.

**Deferred:** Late duplex semantic enrichment IPC (whole-response generation discard already prevents stale apply); packaged OS install measurement recorded as manual evidence.
