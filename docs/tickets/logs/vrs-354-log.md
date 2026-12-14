# VRS-354 Implementation Log

**Ticket:** VRS-354 — Add live suggestion card hold window and fast semantic loose-quotation promotion  
**Branch:** `vrs-354`

---

## Design Review (2026-12-14)

- **Reviewer:** `97197695` (`research`, `Model: 'pro'`)
- **Scope Verdict:** **Keep as one cohesive ticket** (hold window, hover/dismiss, cosine/margin/overlap promotion signals, and semantic-not-ready cue are scoped cleanly without touching locked VRS-322 / VRS-316 gates).

### 1. Codebase Reality Corrections

1. **Card hold-window gap confirmed:** `liveSuggestionStore.ts:150-157` filters `SuggestionTracker` cards to `currentCandidateIds` (bypassing `minDwellMs: 2500`), and `mergeCardsForSearchResult` (`L186-192`) immediately retires all spoken cards to `recentCards` on `hydratedCards.length === 0` unless `card.memoryHint` or `card.canonicalVerseId === frozenRefId`. `SuggestionCardStrip.tsx:219-221` only sets `frozenRefId` on `onPointerDown` (not hover) and lacks a `dismissCard` action.
2. **Loose-quotation bottleneck corrected:** `SuggestionTracker` (`suggestionTracker.ts:100-112`) already bypasses `smoothingAlpha` on initial promotion (`0.60 >= 0.55`). Loose/cross-translation quotes fail because:
   - `FtsLexicalSearchEngine` joins all tokens with `AND` (`src/db/songFtsHelpers.ts:41`), returning `0` lexical hits on a single translation mismatch (e.g. NIV `"one and only son"` vs WEB `"only born Son"`).
   - `semanticToSourceHits` (`src/main/retrieval/retrievalEngine.ts:241-254`) discards cosine `score` and rank-1-vs-rank-2 `margin`, and lacks partial content-word `lexicalOverlap`, causing rank-2 semantic hits (`0.4444 < 0.55`) to abstain.
   - `SuggestionCardStrip.tsx` returns `null` when `cards` and `recentCards` are empty, hiding when semantic search is unavailable/building.

### 2. Blast Radius & Locked Invariants

- **Locked VRS-322 / VRS-316 invariants (preserved unmodified):**
  - `PROMOTION_SCORE_POLICY_VERSION = 'v1'`, `DEFAULT_PROMOTION_MAPPING`, `DEFAULT_PROMOTION_TRACKER_THRESHOLDS` (`promoteThreshold: 0.55`), `V1_LIVE_RETRIEVAL_PROFILE.semanticTimeoutMs === 250`, and `calibratedSemanticHits` cutoffs (`0.65` / `0.69`).
- **Files to touch:**
  - `src/shared/retrieval/fusion.ts` (optional `semanticScore`, `semanticMargin`, `lexicalOverlap`, `lexicalOverlapCount` propagated through `fuseSourceHits` / `expandAdjacentCandidates`).
  - `src/main/retrieval/liveQueryEvidence.ts` & `src/main/retrieval/retrievalEngine.ts` (preserve cosine `semanticScore` + `semanticMargin` in `semanticToSourceHits`; add `scoreLiveCandidateOverlap` against `bible_verses.search_text` for top semantic candidates on `surface === 'live'`).
  - `src/shared/liveSuggestions/promotionScore.ts` & `src/shared/liveSuggestions/types.ts` (additive `semantic_strong_margin` and `semantic_lexical_overlap` boosts gated on `semanticRank`; `heldUntilMs` on `SuggestionCardModel`).
  - `src/renderer/src/stores/liveSuggestionStore.ts` (`DEFAULT_SUGGESTION_HOLD_MS = 12_000`, `holdWindowMs`, `heldUntilMs`, single `holdExpiryTimer`, `dismissCard` + 15 s cooldown, `semanticStatus` + `refreshSemanticStatus`).
  - `src/renderer/src/components/suggestions/SuggestionCardStrip.tsx` (hover `onPointerEnter`/`onPointerLeave` freeze, dismiss button, and non-intrusive `suggestion-semantic-status-cue` when `enabled === true` and semantic is unavailable/building/failed).
- **Affected existing test:** `tests/unit/liveSuggestions/liveSuggestionStore.test.ts:217-238` (`moves an unsupported prior suggestion to Recent after a successful abstention`) must be updated to verify persistence during the 12 s hold window and retirement after expiry.

### 3. Test Plan

- Unit tests: `promotionScore.test.ts` (margin/overlap fast-path + VRS-322 negative controls), `liveSuggestionStore.test.ts` (12 s hold window, hover freeze, expiry timer, `dismissCard` cooldown, immediate replacement, `reset`/`setEnabled(false)` cleanup).
- Retrieval tests: `fusion.test.ts` (metric propagation), `liveQueryEvidence.test.ts` (`scoreLiveCandidateOverlap` + end-to-end NIV John 3:16 vs WEB + sermon abstention).
- Component tests: `suggestionCardStrip.test.tsx` & `SuggestionCardStrip.test.tsx` (hover freeze, dismiss click, semantic-not-ready cue).

---

## Implementation Review

### Iteration 1 — `CHANGES_REQUIRED`

- **Reviewers:** `76002f65` (7 dimensions) and `3c8584e5` (`bugbot` + `security-review`).
- **Findings addressed:**
  1. `SuggestionCardStrip.tsx`: separated hover freeze (`hoveredRefId` ref) from pointer-up so clicking an expired-while-hovered card or its child buttons (`+ Agenda`, translation pills) does not clear `frozenRefId` before `onClick` fires; omitted the empty card-row wrapper when `cards.length === 0`.
  2. `liveSuggestionStore.ts`: delegated `refreshSemanticStatus()` to `mapInstallPhaseToReadiness` with `activeSemanticCorpusId != null` and `semanticStatusGeneration` guard, updated `semanticStatus` when `ingestSnapshot` observes `semanticOutcome === 'included'` or degraded outcomes, and refreshed `heldUntilMs` + scheduled expiry in `recallRecent`.
  3. `retrievalEngine.ts`: calibrated `secondCosine` fallback floor (`0.69` for `longLiveQuery`, `0.65` otherwise) and checked span endpoints.
  4. Added unit/integration coverage for `createRetrievalEngine` + `scoreLiveCandidateOverlap` + `SuggestionTracker`, rank-2 overlap boundary (`0.45` vs `0.55`), `recallRecent` expiry, and hover+click after expiry.

### Iteration 2 — `76002f65` (`PASS`) / `0727097f` (`CHANGES_REQUIRED`)

- **Findings addressed:**
  1. `SuggestionCardStrip.tsx`: added `useEffect` clearing stale `hoveredRefId` when a card leaves `cards`, guarded `handlePointerLeave` so leaving card A never clears card B's freeze, and wired `onPointerCancel`.
  2. `liveSuggestionStore.ts`: returned `'unavailable'` directly in `refreshSemanticStatus()` when `target.isActive && res.data.activeSemanticCorpusId == null` (preventing false `'building'` cues on unloaded indexes), and incremented `semanticStatusGeneration` when `ingestSnapshot` updates `semanticStatus`.

### Iteration 3 — `69e6ecb3` (`PASS`) / `a7e8c0b7` (`CHANGES_REQUIRED`)

- **Findings addressed:**
  1. `retrievalEngine.ts`: moved `scoreLiveCandidateOverlap` **before** `expandAdjacentCandidates`, sorting `fused` semantic candidates by `sourceRanks.semantic` before slicing top 5 so interior verses of multi-verse merged spans (`JHN.3.15`–`JHN.3.17`) receive overlap scores and propagate via `fusion.ts:418-436`.
  2. `SuggestionCardStrip.tsx`: added unmount cleanup `useEffect` clearing `frozenRefId` if the strip unmounts while a card is hovered.
  3. Added regression tests in `fusion.test.ts`, `liveQueryEvidence.test.ts`, and `suggestionCardStrip.test.tsx`.

### Iteration 4 — **PASS** (Both Independent Reviewers)

- **Reviewer 1 (`9d3e806a`):** **PASS** across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`).
- **Reviewer 2 (`ff420f07`, `bugbot` + `security-review`):** **PASS** (0 functional defects; 0 security issues — parameterized SQL, no IPC/preload expansion, plain React text rendering, `Map`/`Set` lookups).

---

## Quality Gates

- `npm run typecheck` (`tsc --noEmit -p tsconfig.node.json --composite false` + `tsconfig.web.json`): **PASS** (exit 0, 0 errors).
- `npx eslint --max-warnings=0` on all 12 touched TS/TSX files (`src/shared/liveSuggestions/types.ts`, `src/shared/liveSuggestions/promotionScore.ts`, `src/shared/retrieval/fusion.ts`, `src/main/retrieval/liveQueryEvidence.ts`, `src/main/retrieval/retrievalEngine.ts`, `src/renderer/src/stores/liveSuggestionStore.ts`, `src/renderer/src/components/suggestions/SuggestionCardStrip.tsx`, `tests/unit/liveSuggestions/liveSuggestionStore.test.ts`, `tests/unit/liveSuggestions/promotionScore.test.ts`, `tests/unit/retrieval/fusion.test.ts`, `tests/unit/retrieval/liveQueryEvidence.test.ts`, `tests/unit/suggestions/suggestionCardStrip.test.tsx`): **PASS** (exit 0, 0 warnings). _(Repo-wide `npm run lint` has 5 pre-existing unrelated warnings on Windows.)_
- `npx jest --maxWorkers=2` on affected suites:
  - 12-suite run (`liveSuggestionStore.test.ts`, `liveSuggestionLifecycle.test.tsx`, `promotionScore.test.ts`, `suggestionTracker.test.ts`, `fusion.test.ts`, `liveQueryEvidence.test.ts`, `semanticReadiness.test.ts`, `suggestionCardStrip.test.tsx`, `components/SuggestionCardStrip.test.tsx`, `LiveTranscriptPanel.test.tsx`, `suggestionMemoryCard.test.tsx`, `liveScriptureE2e.test.ts`): **12 passed, 105 passed tests**.
  - Reviewer 2 (`ff420f07`) also verified 16 suites / 138 tests passed (including secondary retrieval & service-archive suites); Reviewer 1 (`9d3e806a`) verified 15 suites / 109 tests passed.

---

## Completion Summary

1. **10-Second Live Card Hold Window & Visual Drain Bar (`liveSuggestionStore.ts`, `SuggestionCardStrip.tsx`, `main.css`, `types.ts`):**
   - Spoken suggestion cards now carry `heldUntilMs` (`DEFAULT_SUGGESTION_HOLD_MS = 10_000` ms, refined from the `12_000` ms design example to match the 10 s hold UX) and remain active across abstaining utterances until replaced by a new scripture match, accepted, dismissed, or expired via a single scheduled `holdExpiryTimer`.
   - Each held card renders a `2px` bottom countdown bar (`suggestion-hold-bar-<id>`, `@keyframes versai-hold-drain`) that pauses on hover (`frozenRefId`). Hover/pointer-down/leave/cancel/unmount handling keeps expired-while-hovered cards clickable until pointer leave.
   - Added explicit `dismissCard` (`×` button) with a 15 s semantic cooldown bypassed by `reference_resolved` hits, plus refreshed `heldUntilMs` and expiry scheduling on `recallRecent`.
2. **Fast Cross-Translation & Strong-Margin Semantic Promotion (`liveQueryEvidence.ts`, `retrievalEngine.ts`, `fusion.ts`, `promotionScore.ts`):**
   - Preserved normalized cosine `semanticScore` and rank-1 `semanticMargin` in `semanticToSourceHits`, added `scoreLiveCandidateOverlap` against `bible_verses.search_text` for top-5 semantic candidates on `surface === 'live'` before span expansion, and propagated metrics through `fuseSourceHits` and `expandAdjacentCandidates`.
   - Added gated `semantic_strong_margin` (+0.15) and `semantic_lexical_overlap` (`+0.20 * lexicalOverlap`) boosts in `computePromotionScore` while keeping `PROMOTION_SCORE_POLICY_VERSION = 'v1'` and all VRS-322 / VRS-316 invariants untouched.
3. **Non-Intrusive Semantic Readiness Cue (`liveSuggestionStore.ts`, `SuggestionCardStrip.tsx`):**
   - Added `semanticStatus` + `refreshSemanticStatus()` (via `mapInstallPhaseToReadiness` with `semanticStatusGeneration` race guard and live `semanticOutcome` sync) and rendered `suggestion-semantic-status-cue` in the strip header when live listening is enabled and semantic search is unavailable, building, or failed.

---

## Follow-up Fix (`vrs-354-fix`)

### Root Cause & Changes

1. **Invisible hold countdown bar (`SuggestionCardStrip.tsx`):** `tailwind.config.js` maps `primary.DEFAULT` to `'var(--primary)'` (a hex custom property in `src/renderer/src/assets/theme.css`). Tailwind v3 does not generate opacity-modifier classes like `bg-primary/70` for plain CSS custom properties, leaving the hold bar with no background color. Replaced `bg-primary/70` with solid `bg-primary` (`var(--primary)` — `#5c7cff` dark / `#005bfc` light).
2. **Removed obsolete dwell label (`SuggestionCardStrip.tsx`):** Removed `· dwell ${Math.ceil(card.dwellRemainingMs / 1000)}s` from the card footer since the 10-second hold bar supersedes the old 3-second dwell text.
3. **Regression test (`tests/unit/suggestions/suggestionCardStrip.test.tsx`):** Added `renders a solid bg-primary hold bar and omits the obsolete dwell text (VRS-354 fix)`.
4. **Backlog housekeeping (`docs/tickets/`):** Marked `VRS-354` `Complete` in `vrs-354.md` & `vrs-master`, drafted `VRS-357` (shelved), `VRS-358`, and `VRS-359`.

### Follow-up Review Iterations

- **Iteration 1 (`3d79cb51`):** `UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture` — **PASS**; `Consistency` — **CHANGES_REQUIRED** (PowerShell BOM/mojibake in `vrs-354.md`/`vrs-357.md`, stale `bg-primary/70` wording in `vrs-357.md`, missing `vrs-354-fix` log addendum).
- **Iteration 2 (`4bee7204`):** `UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture` — **PASS**; `Consistency` — **CHANGES_REQUIRED** (residual UTF-8 BOM in `docs/tickets/vrs-357.md` and pre-populated `PASS` line in log). Stripped the BOM from `vrs-357.md` and removed the pre-populated line.
- **Iteration 3 (`63db3cfe`):** **PASS** across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`), including byte-level UTF-8/BOM/LF verification.

### Follow-up Quality Gates

- `npm run typecheck`: **PASS** (exit 0).
- `npx eslint --max-warnings=0 src/renderer/src/components/suggestions/SuggestionCardStrip.tsx tests/unit/suggestions/suggestionCardStrip.test.tsx`: **PASS** (exit 0, 0 warnings).
- `npx jest --maxWorkers=1 tests/unit/suggestions/suggestionCardStrip.test.tsx tests/unit/components/SuggestionCardStrip.test.tsx tests/unit/liveSuggestions/liveSuggestionStore.test.ts tests/unit/liveSuggestions/liveSuggestionLifecycle.test.tsx tests/unit/components/LiveTranscriptPanel.test.tsx tests/unit/live/suggestionMemoryCard.test.tsx`: **PASS** (6/6 suites passed, 47/47 tests passed).
