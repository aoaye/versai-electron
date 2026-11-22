# AI-18 — Fix Semantic Search Bundled Model Activation, Throttle Reference Loss, Fused Digits & Suggestion Card Lifecycle

## Design Review

**Date:** 2026-11-22  
**Verdict:** Proceed

### Findings from Code Inspection

1. **Bundled Model Activation (`src/renderer/src/stores/scriptureStore.ts:41`, `src/main/modelManagerDriver.ts:82-132`):**
   - `DEFAULT_SEMANTIC_MODEL_ID` is still `'fast-minilm-l6-v2'`.
   - `autoActivateBundledRetrievalModel()` checks only the persisted `desiredTier` manifest and returns `false` if absent, instead of falling back to `DEFAULT_BUNDLED_RETRIEVAL_MODEL_ID` (`'balanced-bge-small-en'`).
   - `activateRetrievalModel(modelId)` does not call `ensureBundledArtifactInstalled()` before `ensureIndexForModel()`.
2. **UtteranceAssembler Throttle & Fused Digits (`src/shared/liveSuggestions/utteranceAssembler.ts:150-172`, `src/main/retrieval/retrievalEngine.ts:240-275`):**
   - `UtteranceAssembler.ingest()` updates `this.lastCommitted = committed` and `this.lastProvisional = provisional` before checking `if (!reason || sinceTrigger < this.config.throttleMs) return null`, swallowing short references that arrive within 800 ms of a prior trigger.
   - `resolveReferenceCanonicalIds()` drops `<BookId>.<Chapter>.1` when `<Chapter>` is a fused 2-to-4-digit number (`JHN.316.1`, `ROM.828.1`, `PSA.231.1`) instead of splitting into valid `Chapter.Verse` pairs verified against `getOrdinal`.
3. **Card Lifecycle, Session Reset & Duplicate Strip (`src/shared/liveSuggestions/suggestionTracker.ts:130-161`, `src/renderer/src/stores/liveSuggestionStore.ts:222-248,289-294`, `src/renderer/src/components/workspace/OutputPreviewColumn.tsx`):**
   - `SuggestionTracker.ingest()` retains stale un-seen cards with a `0.85` decay and breaks ties in favor of older `promotedAtMs`.
   - `liveSuggestionStore.setEnabled(false)` and `reset()` do not clear `recentCards`.
   - `OutputPreviewColumn.tsx` still mounts a duplicate `SuggestionCardStrip`.
4. **Agenda Addition (`src/renderer/src/components/suggestions/SuggestionCardStrip.tsx`, `src/renderer/src/stores/liveSuggestionStore.ts`, `src/renderer/src/App.tsx`, `src/renderer/src/components/settings/sections/AudioSection.tsx`):**
   - `SuggestionCardStrip` only supports previewing on click; `App.tsx` already has `handleAddScriptureToFlow(title, slides)`. Adding `onAddToAgenda` on `SuggestionCardStrip` + `autoAddLiveSuggestionsToAgenda` in `AppSettings` / `AudioSection` cleanly delivers both manual `+ Agenda` and optional auto-add.

### Blast Radius

| Area | Files |
| ---- | ----- |
| Bundled Model Activation | `src/renderer/src/stores/scriptureStore.ts`, `src/main/modelManagerDriver.ts` |
| Throttle & Fused Digits | `src/shared/liveSuggestions/utteranceAssembler.ts`, `src/main/retrieval/retrievalEngine.ts` |
| Suggestion Lifecycle & Agenda | `src/shared/liveSuggestions/suggestionTracker.ts`, `src/renderer/src/stores/liveSuggestionStore.ts`, `src/renderer/src/components/suggestions/SuggestionCardStrip.tsx`, `src/renderer/src/components/workspace/LiveTranscriptPanel.tsx`, `src/renderer/src/components/workspace/OutputPreviewColumn.tsx`, `src/renderer/src/App.tsx`, `src/shared/types.ts`, `src/main/store.ts`, `src/renderer/src/stores/settingsStore.ts`, `src/renderer/src/components/settings/sections/AudioSection.tsx`, `src/renderer/src/components/settings/settingsSearch.ts` |
| Tests | `tests/unit/retrieval/bundledActivationFallback.test.ts` (new), `tests/unit/liveSuggestions/utteranceAssembler.test.ts`, `tests/unit/liveSuggestions/suggestionTracker.test.ts`, `tests/unit/retrieval/retrievalEngine.test.ts`, `tests/unit/components/SuggestionCardStrip.test.tsx` (or new) |

### Duplication Check

- Reuse `DEFAULT_BUNDLED_RETRIEVAL_MODEL_ID` and `ensureBundledArtifactInstalled` (`src/main/retrieval/bundledArtifacts.ts`).
- Reuse `buildAlignedAndFittedScriptureSlides` + `loadVersesForHydrated` inside `liveSuggestionStore` (`resolveCardSlides`) for both `acceptCard` (preview) and `addCardToAgenda` (`+ Agenda`) instead of duplicating verse-loading/slide-fitting logic.

### Edge Cases & Failure Modes

- **Fused digits:** Only split when raw `<BookId>.<Chapter>.1` fails `getOrdinal`, `<Verse>` is `1`, and `<Chapter>` has 2–4 digits; validate candidate `Book.Ch.Vs` via `getOrdinal` (preferring split points where `getOrdinal` succeeds, e.g., `316` -> `3.16`, `231` -> `23.1` or `2.31` ordered sensibly—preferring longer valid chapter first or returning valid matches). Note: if `JHN.31.6` doesn't exist (John has 21 chapters), `JHN.3.16` is uniquely valid; if both `PSA.23.1` and `PSA.2.31` exist? Wait: Psalm 2 only has 12 verses, so `PSA.23.1` is uniquely valid! Where multiple splits are valid (e.g., `PSA.1191` -> `119.1` vs `11.91` invalid), `getOrdinal` filters out invalid splits, and if >1 remain, emit in deterministic order (longest valid chapter or 1-digit/2-digit preference).
- **Displaced cards & frozen card:** When new matches arrive in `liveSuggestionStore`, displaced visible cards (not in the new `hydratedCards` set) move to `recentCards` (deduped, capped at 12), unless `frozenRefId` is actively held by pointer down.
- **Session stop / reset:** `setEnabled(false)` and `reset()` clear both `cards` and `recentCards`.
- **`autoAddLiveSuggestionsToAgenda`:** Only fires after `acceptCard` succeeds (`onPreview` completes without error) and `onAddToAgenda` is provided.

### Test Plan

- Unit test `autoActivateBundledRetrievalModel` & `activateRetrievalModel` fallback from `'fast-minilm-l6-v2'` to `'balanced-bge-small-en'`.
- Unit test `UtteranceAssembler`: short `"John 3:16"` / `"John 3 verse 16"` within 800 ms of prior trigger is not swallowed.
- Unit test `resolveReferenceCanonicalIds` fused-digit splitting (`JHN.316.1` -> `JHN.3.16`, `PSA.231.1` -> `PSA.23.1`, `ROM.828.1` -> `ROM.8.28`) while preserving normal valid refs (`JHN.3.16`, `PSA.119.105`).
- Unit/component test `SuggestionTracker` / `liveSuggestionStore` / `SuggestionCardStrip`: current-trigger replacement, displaced cards -> `recentCards`, `reset()`/`setEnabled(false)` clears `recentCards`, `+ Agenda` button, and `OutputPreviewColumn` no longer renders `SuggestionCardStrip`.

## Implementation Review

**Date:** 2026-11-22  
**Iteration 1:** `CHANGES_REQUIRED` (`46037fac-5589-4301-ab2e-a0ae5ad959e3`) — identified fused-digit cue gap in `PROVISIONAL_REFERENCE_CUE_RE`, stale decaying cards retained by `SuggestionTracker` in `liveSuggestionStore`, and missing displacement/agenda tests.  
**Iteration 2:** `PASS` (`69aaa2f6-9c53-4b95-965b-8332a830920c`) across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`).

### Verified Quality Gates

- `npm run typecheck`: PASS (`typecheck:node` and `typecheck:web` exited 0)
- `npm run lint`: PASS (0 errors; 1 pre-existing warning in `src/renderer/src/App.tsx:928`)
- `npx jest tests/unit/liveSuggestions/ tests/unit/retrieval/bundledActivationFallback.test.ts tests/unit/retrieval/fusedDigits.test.ts tests/unit/settingsSearch.test.ts --no-coverage`: PASS (13 suites, 91 tests passed)

## Completion Summary

- **Bundled Semantic Model Activation (`scriptureStore.ts`, `modelManagerDriver.ts`):** Updated `DEFAULT_SEMANTIC_MODEL_ID` to `'balanced-bge-small-en'` and added fallback in `autoActivateBundledRetrievalModel()` and `activateRetrievalModel()` to install/activate the bundled `'balanced-bge-small-en'` artifact when `'fast-minilm-l6-v2'` is unavailable.
- **Throttle-Safe Reference Triggering & Fused-Digit Splitting (`utteranceAssembler.ts`, `retrievalEngine.ts`):** Updated `UtteranceAssembler.ingest()` to preserve `lastCommitted`/`lastProvisional` when throttled and bypass `throttleMs` on scripture reference cues (including fused-digit refs like `"John 316"` and `"Romans 828"`). Added fused 2–4 digit chapter/verse splitting in `resolveReferenceCanonicalIds()` verified via `getOrdinal`.
- **Card Lifecycle, Session Reset, Duplicate Strip Removal & Agenda Add (`suggestionTracker.ts`, `liveSuggestionStore.ts`, `SuggestionCardStrip.tsx`, `LiveTranscriptPanel.tsx`, `OutputPreviewColumn.tsx`, `App.tsx`, `AudioSection.tsx`, `settingsSearch.ts`, `types.ts`, `store.ts`, `settingsStore.ts`):** Replaced active cards with current-trigger matches, moved displaced cards to `recentCards`, cleared both `cards` and `recentCards` on `reset()`/`setEnabled(false)`, removed the duplicate `SuggestionCardStrip` from `OutputPreviewColumn.tsx`, and added both `+ Agenda` card action and `autoAddLiveSuggestionsToAgenda` setting.
- **Tests Added:**
  - `tests/unit/retrieval/bundledActivationFallback.test.ts` (3 tests)
  - `tests/unit/retrieval/fusedDigits.test.ts` (2 tests)
  - `tests/unit/liveSuggestions/liveSuggestionLifecycle.test.tsx` (5 tests)
  - `tests/unit/liveSuggestions/utteranceAssembler.test.ts` (short-reference & fused-digit throttle test)
