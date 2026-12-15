# VRS-356 Implementation Log

**Ticket:** VRS-356 — Fix High (`Parakeet`) continuous-paragraph scripture drops via shorter segment cadence and multi-reference extraction  
**Branch:** `vrs-356`

---

## Design Review (2026-12-14)

- **Reviewer:** `505725cf` (`research`, `Model: 'pro'`)
- **Scope Verdict:** **Keep as one cohesive ticket** (producer cadence in `PackedAsrEngine` + consumer multi-reference extraction in `UtteranceAssembler` / `liveSuggestionStore` solve the single continuous-speaking scripture-drop failure on **High** without touching `VadPipeline` / `SileroVad`, `Nemotron`, `Ultra` Pass-2, `VRS-358`, or `VRS-359`).

### 1. Blast Radius & Callers

- `src/main/transcription/parakeetOfflineDecoder.ts`: extract `findLowestEnergyCut(samples, sampleRate, options)` from `splitAudioAtSilenceValleys` (keeping `[11 s, 18 s]` defaults intact).
- `src/main/transcription/packedAsrEngine.ts`: `parakeet-tdt-en`-only clause micro-pause flush (`>= 2.0 s` buffer, `>= 500 ms` active speech, `>= 280 ms` low-energy pause at pause midpoint) and `[8 s, 12 s]` silence-valley rollover preserving sample-accurate remainder timing. (Two existing flat-amplitude tests in `tests/unit/transcription/packedAsrEngine.test.ts:560-581, 902-931` reflect the old 30 s cap and will be updated intentionally.)
- `src/shared/transcription/liveAsrProfiles.ts`: update `parakeet-tdt-en` `windowMs: 12000` and metadata `notes`.
- `src/shared/liveSuggestions/types.ts`, `boundedQueryWindow.ts`, `utteranceAssembler.ts`: add `SearchTrigger.subQueries?: readonly string[]`, `buildSegmentSubQueries` (reusing `segmentSentences` from `src/shared/textSegmenter.ts`), `lastEmittedCommittedLength` tracking for throttled `streaming-direct` finals, spoken number-word reference cues, and orphan `"verse <N>"` continuation anchoring.
- `src/renderer/src/stores/liveSuggestionStore.ts`: sequential `subQueries` execution (avoiding `supersedeKey: 'live-semantic'` self-cancellation), `canonicalVerseId` candidate merge/dedupe, single `hydrateCanonicalRefs` + `tracker.ingest`, and `referenceResolvedIds` cooldown bypass.

### 2. Test Plan

- `tests/unit/transcription/parakeetOfflineDecoder.test.ts`: `findLowestEnergyCut` custom `[8 s, 12 s]` window, flat amplitude, invalid `sampleRate`.
- `tests/unit/transcription/packedAsrEngine.test.ts`: `parakeet-tdt-en` 350 ms clause micro-pause flush, 120 ms consonant/breath dip non-split, quiet speaker (`peak 0.03`), `[8 s, 12 s]` valley rollover with remainder timing, updated 12 s ceiling tests, `Nemotron` / `Ultra` unchanged.
- `tests/unit/liveSuggestions/boundedQueryWindow.test.ts` & `utteranceAssembler.test.ts`: `buildSegmentSubQueries` multi-sentence / unpunctuated overlap / `NUMBERISH` comma guard / reference isolation, early+late citation preservation on 70+ word finals, throttled `streaming-direct` retention, orphan `"verse 28"` anchoring, `local-agreement-2` 500-token `O(1)` hop.
- `tests/unit/liveSuggestions/liveSuggestionStore.test.ts` & `spokenReferenceExtraction.test.ts`: 20+ s continuous multi-scripture paragraph end-to-end surfacing all references in order without self-cancelling, deduplication, and `referenceResolvedIds` cooldown bypass.

---

## Implementation Review

### Iteration 1

- **Reviewers:** `2bf49b19` (all 7 dimensions) and `b76ca39d` (`bugbot`)
- **Verdict:** **CHANGES_REQUIRED**
- **Findings addressed:**
  1. `src/shared/liveSuggestions/utteranceAssembler.ts`: stripped trailing punctuation and `:verse` / `verse ...` in `extractTrailingBookChapterPrefix`, stripped leading `and ` before joining orphan verse continuations, added `ch\.?`/`vs?\.?` to `PROVISIONAL_REFERENCE_CUE_RE`, aligned `local-agreement-2` `scanOrigin` `-120` lookback to whitespace boundaries, and verified `parseEmbeddedSpokenReferences` end-to-end (`ROM.8.28`, `JHN.3.17`).
  2. `src/shared/liveSuggestions/boundedQueryWindow.ts`: added `ABBREVIATED_CITATION_END_RE` sentence merging (`mergeAbbreviatedSentences`), lowercase post-period reference splitting in `splitSafeClauses`, forward-progress `emittedCount` advancement in `splitOverlappingWordWindows`, and newest-tail retention in `maxSubQueries`.
  3. `src/renderer/src/stores/liveSuggestionStore.ts`: isolated dismissed-card cooldown bypass strictly to `referenceResolvedIds`, preserved degraded `semanticOutcome` over `'reference_resolved'`, capped merged hydration candidates at `.slice(0, 50)`, and added tests for partial/total sub-query failure, generation cancellation, and non-ref cooldown isolation.
  4. `src/main/transcription/parakeetOfflineDecoder.ts` & `packedAsrEngine.ts`: guarded `findLowestEnergyCut` bounds/finiteness, added `parakeetActiveSpeechSamples === 0` guard in `rolloverParakeetSegment`, and incremented `revision: ++this.revision` in `flushParakeetSegment`.

### Iteration 2

- **Reviewers:** `818dacaf` (all 7 dimensions — **CHANGES_REQUIRED**) and `dcae1e34` (`bugbot` — **PASS**)
- **Findings addressed from `818dacaf`:**
  1. `src/shared/liveSuggestions/utteranceAssembler.ts`: updated `PROVISIONAL_REFERENCE_CUE_RE` (`[a-z]{2,}\.?\s+`) so abbreviated citations (`Gen. 1:1`, `Ps. 23:1`, `1 Cor. 13:4`) match end-to-end; reused exported `mergeAbbreviatedSentences` in `extractTrailingBookChapterPrefix` and stripped from the last `:\s*\d+` to handle comma-trailing prose/verse lists (`"Turn to John 3:16, for God..."`) and multi-citation sentences.
  2. `src/shared/liveSuggestions/boundedQueryWindow.ts`: bounded coalescing caps by `Math.min(maxClauseWords, options.maxQueryWords)` and `Math.min(maxClauseChars, options.maxQueryChars)`.
  3. `src/renderer/src/stores/liveSuggestionStore.ts`: reused `outcomeOmitsSemantic` from `src/shared/retrieval/semanticReadiness.ts`.
  4. Tests (`utteranceAssembler.test.ts` & `liveSuggestionStore.test.ts`): added tests for comma-trailing `John 3:16, for God...` -> `JHN.3.17`, abbreviated citations (`Gen. 1:1`, `Ps. 23:1`, `1 Cor. 13:4`), `local-agreement-2` `scanOrigin` `-120` whitespace alignment, and degraded `semanticOutcome: 'unavailable'` preservation.

### Iteration 3 (Final)

- **Reviewer:** `ef28a605` (`research`, `Model: 'pro'`, all 7 dimensions + `bugbot`)
- **Verdict:** **PASS** (UX: PASS, Correctness: PASS, Edge cases: PASS, Performance: PASS, Testing: PASS, Architecture: PASS, Consistency: PASS)

---

## Quality Gates

- **Prettier:** `npx prettier --write` on touched files — clean.
- **`npm run typecheck`** (`typecheck:node` + `typecheck:web`): exited **0** (0 errors).
- **Targeted ESLint:** `npx eslint --max-warnings=0` on all 12 touched `.ts` files — exited **0** (0 warnings, 0 errors). _(Repo-wide `npm run lint` reports 0 errors and 5 pre-existing unrelated warnings in `src/renderer/src/App.tsx:1009` and `tests/e2e/workspace-viewport.test.ts:193,199,220,290`.)_
- **Jest (`npx jest --maxWorkers=1`):**
  - **8 primary affected suites** (`parakeetOfflineDecoder.test.ts`, `packedAsrEngine.test.ts`, `liveAsrProfiles.test.ts`, `boundedQueryWindow.test.ts`, `utteranceAssembler.test.ts`, `liveSuggestionStore.test.ts`, `spokenReferenceExtraction.test.ts`, `SuggestionCardStrip.test.tsx`): **PASS — 8/8 suites, 88/88 tests**.
  - **17 liveSuggestions + transcription/IPC suites** (verified by Iteration 3 reviewer `ef28a605`): **PASS — 17/17 suites, 162/162 tests**.
  - _(Note: Running all of `tests/unit/transcription/` + `tests/unit/liveSuggestions/` passes 38 suites with 1 skipped (`moonshineLive.integration.test.ts`) and 1 unrelated pre-existing Windows DirectML fallback failure (`tests/unit/transcription/whisperSecondPassFinalizer.test.ts:53`).)_

---

## Completion Summary

- **High (`parakeet-tdt-en`) Clause & Valley Cadence (`parakeetOfflineDecoder.ts`, `packedAsrEngine.ts`, `liveAsrProfiles.ts`):** Extracted `findLowestEnergyCut` from `splitAudioAtSilenceValleys` (`parakeetOfflineDecoder.ts:94-146`), added 20 ms adaptive-RMS micro-pause flushing (`>= 2 s` segment, `>= 0.5 s` active speech, `>= 280 ms` pause) and `[8 s, 12 s]` silence-valley rollover with sample-accurate remainder timing and `revision: ++this.revision` (`packedAsrEngine.ts:433-504, 725-732, 786-893`), and updated `parakeet-tdt-en` `windowMs` to `12000` (`liveAsrProfiles.ts:150, 159`). `Nemotron`, `Zipformer`, `Qwen`, `Ultra` Pass-2, and `SileroVad` remain untouched.
- **Multi-Reference & Multi-Clause Extraction (`types.ts`, `boundedQueryWindow.ts`, `utteranceAssembler.ts`):** Added `SearchTrigger.subQueries`, `buildSegmentSubQueries` (sentence/clause splitting with `mergeAbbreviatedSentences`, `NUMBERISH_START_RE` guard, overlapping run-on windows, reference-from-semantic isolation, and newest-tail cap), `lastEmittedCommittedLength` retention for throttled `streaming-direct` finals, `PROVISIONAL_REFERENCE_CUE_RE` abbreviated-citation support, and `extractTrailingBookChapterPrefix` orphan-verse anchoring.
- **Sequential Multi-Reference Retrieval (`liveSuggestionStore.ts`):** Executed `trigger.subQueries` sequentially (avoiding `supersedeKey: 'live-semantic'` self-cancellation), merged/deduped candidates by `canonicalVerseId` via `computePromotionScore`, preserved `referenceResolvedIds`-only dismissed-cooldown bypass and `outcomeOmitsSemantic` degraded outcomes, and hydrated `.slice(0, 50)` in a single `SuggestionTracker.ingest` pass.
