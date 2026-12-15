# VRS-358 Implementation Log

**Ticket:** VRS-358 — Add "past" suggestion card stack with independent per-card hold timers  
**Branch:** `vrs-357` (shipped together with VRS-357 and VRS-359)

---

## Design Review (2026-12-15)

- **Reviewer:** `ac847406` (combined Design Review for VRS-357 + VRS-358 + VRS-359)
- **Blast Radius:** `src/shared/liveSuggestions/types.ts`, `src/renderer/src/stores/liveSuggestionStore.ts`, `src/renderer/src/components/suggestions/SuggestionCardStrip.tsx`, `tests/unit/liveSuggestions/liveSuggestionStore.test.ts`, `tests/unit/components/SuggestionCardStrip.test.tsx`.
- **Proposal:**
  - Add `cardState?: 'current' | 'past'` on `SuggestionCardModel` and export `MAX_VISIBLE_CARDS = 3`.
  - In `mergeCardsForSearchResult`: demote held previous `current` leader to `past` preserving its original `heldUntilMs` (never resetting timer); keep existing held `past` cards most-recent first; enforce `MAX_VISIBLE_CARDS = 3` (retiring oldest non-frozen overflow to `recentCards`); never demote `memoryHint` cards; re-detecting a shown verse promotes it in place without duplicates.
  - Clicking a `past` card accepts it and re-promotes it to `current` with a fresh hold window.
  - Render `past` cards smaller (`min-w-[10rem] max-w-[13.5rem]`), `border-dashed`, `opacity-75`, top-aligned (`items-start`), with independent countdown bars.

---

## Implementation Review

- **Reviewers:** `517b597f` (all 7 dimensions) and `305345f7` (`bugbot`)
- **Verdict:** **PASS**

## Quality Gates

- `npm run typecheck`: passed (0 errors).
- Targeted `npx eslint --max-warnings=0` on all 8 touched TS/TSX files: passed (0 warnings, 0 errors).
- `npx jest --maxWorkers=1`: **5/5 suites, 44/44 tests passed**.

## Completion Summary

- Added `SuggestionCardState` (`'current' | 'past'`) in `src/shared/liveSuggestions/types.ts`, `MAX_VISIBLE_CARDS = 3` and `prependRecentCards` in `src/renderer/src/stores/liveSuggestionStore.ts`, `mergeCardsForSearchResult` demotion preserving `heldUntilMs` and `frozenRefId`, `acceptCard` past re-promotion, and `past` card styling (`border-dashed`, `opacity-75`, smaller width, `items-start` top-alignment) in `SuggestionCardStrip.tsx`.
