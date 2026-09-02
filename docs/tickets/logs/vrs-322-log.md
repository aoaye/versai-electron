## Design Review

**Date:** 2026-09-02  
**Verdict:** Proceed

### Blast radius

| Area          | Files                                                                    |
| ------------- | ------------------------------------------------------------------------ |
| Shared fusion | `retrieval/fusion.ts` — optional `sourceRanks` on candidates             |
| Shared live   | `promotionScore.ts`, `suggestionTracker.ts`, `types.ts`, `index.ts`      |
| Renderer      | `liveSuggestionStore.ts` (ingest path; no Preview/Live automation)       |
| Gates         | `scripts/live-scripture-benchmark/promotion-thresholds.v1.json`          |
| Tests         | `promotionScore.test.ts`, `suggestionTracker.test.ts`, fusion assertions |

### Interface proposal

- Keep `RetrievalCandidate.score` as raw RRF for ordering/debug
- Add `sourceRanks` from fusion for evidence mapping
- `NormalizedPromotionScore` (policy `v1`, value in `[0,1]`, components, reasons, raw RRF)
- Tracker smooths/promotes on `promotion.value`; defaults retargeted to `[0,1]` space from frozen gates
- Gates JSON labelled regression-only; `automation.allowAuto*` false

### Test plan

Semantic-only rank-1 promotes; weak/noisy/stale abstain; reference precedence; hysteresis/dwell; gate artifact sync.

## Implementation review

**Date:** 2026-09-02  
**Verdict:** PASS (quality gates)

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 1938 passed

## Completion summary

Normalized live scripture promotion away from raw RRF thresholds so rank-one semantic paraphrases can promote while weak single-source hits abstain.

**Shared:** `promotionScore.ts` maps reference/lexical/semantic/agreement evidence into versioned `[0,1]` scores; fusion now carries `sourceRanks`; tracker promotes on promotion value and traces raw RRF + reasons.

**Gates:** `scripts/live-scripture-benchmark/promotion-thresholds.v1.json` freezes regression-only thresholds with automation flags forced false.

**Invariant:** RRF remains ordering/debug only — never labelled confidence. Field calibration remains VRS-317/VRS-216.
