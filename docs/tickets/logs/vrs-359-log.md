# VRS-359 Implementation Log

**Ticket:** VRS-359 — Show multiple simultaneous suggestion cards for one utterance as a scored group  
**Branch:** `vrs-357` (shipped together with VRS-357 and VRS-358)

---

## Design Review (2026-12-15)

- **Reviewer:** `ac847406` (combined Design Review for VRS-357 + VRS-358 + VRS-359)
- **Blast Radius:** `src/shared/liveSuggestions/types.ts`, `src/shared/liveSuggestions/promotionScore.ts`, `src/renderer/src/stores/liveSuggestionStore.ts`, `src/renderer/src/components/suggestions/SuggestionCardStrip.tsx`, `tests/unit/liveSuggestions/suggestionTracker.test.ts`, `tests/unit/liveSuggestions/liveSuggestionStore.test.ts`, `tests/unit/components/SuggestionCardStrip.test.tsx`.
- **Proposal:**
  - Add `groupId?: string | null` and `groupRole?: 'leader' | 'alternative'` on `SuggestionCardModel`.
  - Export `MAX_GROUP_CARDS = 2`, `GROUP_ALTERNATIVE_MIN_SCORE = 0.65`, `GROUP_ALTERNATIVE_MAX_MARGIN = 0.12`, and pure `selectSuggestionGroup(ranked)` in `promotionScore.ts` without changing `V1_LIVE_RETRIEVAL_PROFILE` or `DEFAULT_PROMOTION_TRACKER_THRESHOLDS`.
  - In `runLiveSearch`, stamp shared `groupId: trigger.id` and `groupRole` (`'leader'` / `'alternative'`).
  - On demotion by a new utterance, collapse multi-card groups to their leader only as 1 `past` card (retiring secondary alternatives to `recentCards`). Accepting any card in a group moves its siblings to `recentCards`.
  - Render secondary `alternative` cards smaller (top-aligned, solid subtle border) behind a vertical divider + `"Also possible"` label (only on the active `current` group).

---

## Implementation Review

- **Reviewers:** `517b597f` (all 7 dimensions) and `305345f7` (`bugbot`)
- **Verdict:** **PASS**

## Quality Gates

- `npm run typecheck`: passed (0 errors).
- Targeted `npx eslint --max-warnings=0` on all 8 touched TS/TSX files: passed (0 warnings, 0 errors).
- `npx jest --maxWorkers=1`: **5/5 suites, 44/44 tests passed**.

## Completion Summary

- Added `groupId`, `groupRole` (`'leader' | 'alternative'`) in `src/shared/liveSuggestions/types.ts`, `selectSuggestionGroup` (`MAX_GROUP_CARDS = 2`, `GROUP_ALTERNATIVE_MIN_SCORE = 0.65`, `GROUP_ALTERNATIVE_MAX_MARGIN = 0.12`) in `promotionScore.ts`, group assignment in `runLiveSearch` (exempting multi-subQuery VRS-356 triggers), leader-only `past` collapse on demotion, sibling dismissal on accept, and `"Also possible"` divider + smaller alternative cards in `SuggestionCardStrip.tsx`.
