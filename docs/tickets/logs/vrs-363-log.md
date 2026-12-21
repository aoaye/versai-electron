# VRS-363 — Calibrate semantic-only promotion thresholds, fragment gating, and tied-group selection

## Design Review

**Reviewed against:** `main` (`e22e0e87`)
**Verdict:** **READY TO IMPLEMENT**

### 1. Blast Radius

- `src/shared/liveSuggestions/promotionScore.ts`: add `UNCORROBORATED_SEMANTIC_PENALTY = 0.12`, tighten `semanticStrongMarginBoost` (`cosine >= 0.76` or `cosine >= 0.68 && margin >= 0.06`), add `PromotionQueryContext` (`wordCount`, `triggerReason`) short-fragment gating (`SHORT_FRAGMENT_MIN_WORDS = 4`), and calibrate `GROUP_ALTERNATIVE_MIN_SCORE` (`0.65` → `0.55`) and `GROUP_ALTERNATIVE_MAX_MARGIN` (`0.12` → `0.15`).
- `src/shared/liveSuggestions/suggestionTracker.ts`: add optional `queryContext` to `SuggestionTrackerInput`, forward it to `computePromotionScore`, store lexical/overlap evidence metadata on `RefState`, and break **same-tick** ties (`a.promotedAtMs === b.promotedAtMs`) by `smoothedScore` → lexical/overlap evidence → `rawRrfScore` (preserving cross-tick incumbency).
- `src/shared/liveSuggestions/utteranceAssembler.ts`: add `minNonCuePartialWords = 4` to `UtteranceAssemblerConfig` / `DEFAULT_UTTERANCE_ASSEMBLER_CONFIG` to gate non-final `meaningful_tokens` triggers without `hasReferenceCue` when `queryWordCount < 4` (preserving `segment_finality`, `pause`, `max_interval`, and `hasReferenceCue`).
- `src/renderer/src/stores/liveSuggestionStore.ts`: pass `queryContext: { wordCount: trigger.window.queryWordCount, triggerReason: trigger.reason }` into `tracker.ingest(...)`.

### 2. Root-Cause Math & Calibration

1. **Casual conversation false promotions:** `semanticWeight = 0.60` alone exceeded `promoteThreshold = 0.55` even with zero margin/overlap boosts. Applying `UNCORROBORATED_SEMANTIC_PENALTY = 0.12` when `candidate.semanticScore != null` and both `semanticStrongMarginBoost === 0` and `semanticOverlapBoost === 0` drops weak uncorroborated semantic hits to `0.48 < 0.55` (`'weak_uncorroborated_semantic'`) while preserving `promoteThreshold = 0.55` (`promotion-thresholds.v1.json`) and all legacy synthetic tests.
2. **Short 3-word partial fragments (`"Let every man"`):** Gating non-cue `meaningful_tokens` below 4 words in `UtteranceAssembler` plus capping `< 4`-word unverified fragments without `hasReference`/`verifiedWording` (and without strong margin on finals) to `0.48 < 0.55` (`'short_unverified_fragment'`) suppresses premature false holds while keeping `"Jesus wept"` (`verifiedWording: true`, `>= 0.70`), `"John 3:16"` (`hasReference: true`, `>= 0.70`), and strong-margin paraphrases (`"Jesus cried"` on pause/finality) working immediately.
3. **Tied `0.0164` pairs dropping runner-ups:** `GROUP_ALTERNATIVE_MIN_SCORE = 0.65` created a `[0.55, 0.65)` dead zone where promoted rank-1 semantic (`0.60`) and rank-2 semantic with 100% overlap (`0.6444`) were always dropped. Lowering `GROUP_ALTERNATIVE_MIN_SCORE` to `0.55`, raising `GROUP_ALTERNATIVE_MAX_MARGIN` to `0.15`, and breaking same-tick ties by lexical/overlap evidence surfaces tied pairs cleanly under `"Also possible"`.

### 3. Test Plan

- `tests/unit/liveSuggestions/promotionScore.test.ts`: casual semantic-only abstention, high-cosine/margin promotion, 3-word fragment gating, `"Jesus wept"` / `"Jesus cried"` / `"John 3:16"` fast-path preservation.
- `tests/unit/liveSuggestions/suggestionTracker.test.ts`: tied `0.0164` pairs (James 1:25 + Luke 12:43; James 1:19 + Philippians 4:1) surfacing via `selectSuggestionGroup` with deterministic same-tick tie-breaking.
- `tests/unit/liveSuggestions/utteranceAssembler.test.ts`: 3-word non-final fragment suppressed vs 7-word completed clause + explicit ref / finalized short verse emitted immediately.
- `tests/unit/liveSuggestions/liveSuggestionStore.test.ts`: end-to-end real-speech regression sequences.

## Implementation Review Log

### Pass 1

- **Reviewer 1 (7-dimension):** `PASS` across all 7 dimensions.
- **Reviewer 2 (defect-first & math/edge-case):** `CHANGES_REQUIRED`
  - **Finding fixed after Pass 1:** In `src/shared/liveSuggestions/utteranceAssembler.ts`, returning `null` for `< minNonCuePartialWords` without updating `lastCommitted` caused unchanged re-emitted 3-word non-final snapshots to reset `lastSpeechActivityMs` and permanently shadow `pause` and `max_interval`. Fixed by tracking `lastObservedCommitted` / `lastObservedProvisional` (cleared in `reset()`), falling through to `pause` / `max_interval` when eligible, and deduplicating `nextQueryOriginCommittedLength`. Added regression assertion in `utteranceAssembler.test.ts`.

### Pass 2

- **Reviewer 1 (7-dimension):** **`PASS`** across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`).
- **Reviewer 2 (defect-first & math/edge-case):** **`PASS`** (0 blocking defects; independently ran `npm run typecheck`, `eslint --max-warnings=0`, and 4/4 suites 61/61 tests).

## Completion Summary

- Calibrated `src/shared/liveSuggestions/promotionScore.ts`: tightened `semanticStrongMarginBoost` (`cosine >= 0.76` or `cosine >= 0.68 && margin >= 0.06`), added `UNCORROBORATED_SEMANTIC_PENALTY = 0.12` (dropping casual weak semantic-only hits to `0.48 < 0.55`), added `SHORT_FRAGMENT_MIN_WORDS = 4` cap (`0.48`), lowered `GROUP_ALTERNATIVE_MIN_SCORE` (`0.65` → `0.55`), raised `GROUP_ALTERNATIVE_MAX_MARGIN` (`0.12` → `0.15`), and added `1e-9` float tolerance in `selectSuggestionGroup`.
- Updated `src/shared/liveSuggestions/suggestionTracker.ts` to forward `queryContext` and break same-tick ties (`a.promotedAtMs === b.promotedAtMs`) by `smoothedScore` → `lexicalEvidenceScore` → `rawRrfScore` while preserving cross-tick incumbency.
- Added `minNonCuePartialWords = 4` gating in `src/shared/liveSuggestions/utteranceAssembler.ts` with `lastObservedCommitted` / `lastObservedProvisional` tracking so unchanged short fragments cleanly fall through to `pause` / `max_interval`.
- Wired `queryContext` (`wordCount`, `triggerReason`) in `src/renderer/src/stores/liveSuggestionStore.ts`.
- Verified with Prettier + `eslint --max-warnings=0` (exit 0), `typecheck:node` (0 errors; `typecheck:web` 0 errors in VRS-363 files), and Jest across 16 affected suites (135/135 tests passing).
