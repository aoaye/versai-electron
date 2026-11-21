# AI-04 — Polish Retrieval Tier UI, Suggestion Card Translation Pills & Multi-Style Centroid

## Design Review

**Date:** 2026-11-21  
**Verdict:** Proceed

### Blast radius

| Area                                  | Files                                                                                                                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Retrieval Quality Settings UI         | `src/renderer/src/components/settings/sections/AudioSection.tsx`, `src/renderer/src/components/settings/settingsSearch.ts`                                                      |
| Translation Mention Detection & Pills | `src/shared/liveSuggestions/translationMentions.ts` (new), `src/renderer/src/components/suggestions/SuggestionCardStrip.tsx`                                                    |
| Multi-Style Centroid Benchmark        | `scripts/retrieval-benchmark/` (`npm run benchmark:retrieval`) — run and record exact-verse vs. paraphrase baseline metrics in this log before any matrix replacement           |
| Tests                                 | `tests/unit/spokenTranslationMentions.test.ts` (new), `tests/unit/components/SuggestionCardStrip.test.tsx` (or `tests/unit/ui/`), `tests/unit/components/AudioSection.test.tsx` |

### Duplication check

- Reuse `window.api.retrieval.listModels()`, `setDesiredTier()`, and `installModel()` (`src/shared/ipc/versaiApi.ts:1279-1283`) rather than adding new IPC channels.
- Reuse `window.api.bible.hydrateCanonicalRefs()` and `useBibleStore.installedBibles` / `useSettingsStore` (`primaryTranslationId`, `secondaryTranslationId`) for translation pill previewing in `SuggestionCardStrip.tsx`.
- Reuse `SettingsRow`, `Label`, `Select`, and `Button` (`UI-01` primitives) in `AudioSection.tsx` and `SuggestionCardStrip.tsx`.

### Interface proposal

1. **Retrieval Quality Row (`AudioSection.tsx`, `settingsSearch.ts`):**
   - Add `<SettingsRow id="live-retrieval-quality" visible={show('live-retrieval-quality')}>` with plain operator copy (`UI-10`: _"Balanced — Instant Offline (Bundled)"_ vs. _"Accurate / Multilingual — Optional Download"_).
   - Fetch `window.api.retrieval.listModels()` on mount, call `window.api.retrieval.setDesiredTier(tier)` on selection, and offer a compact `Download` `Button` if `accurate` is selected while not yet installed.
2. **Translation Mention Detector (`src/shared/liveSuggestions/translationMentions.ts`):**
   - `detectMentionedTranslation(text: string): string | null` maps explicit abbreviations (`KJV`, `NKJV`, `NIV`, `ESV`, `NLT`, `CSB`, `NASB`, `AMP`, `MSG`, `WEB`, `ASV`, `RVR1960`) and spoken names (`"King James"`, `"New International"`, `"Amplified"`, `"The Message"`) to translation abbreviations.
3. **Suggestion Card Translation Pills (`SuggestionCardStrip.tsx`):**
   - Render compact `flex-wrap` translation pills (`primaryTranslationId`, `secondaryTranslationId`, plus `mentionedTranslation` if installed) inside each card without nesting interactive `<button>` inside `<button>` (use a `div[role="button"]` card container or separate click target for card body vs. pill `Button`s so HTML button nesting is valid!).
   - Clicking a pill updates that card's active translation preview via `window.api.bible.hydrateCanonicalRefs()` without firing `onAccept`.

### Edge cases & failure modes

- **Valid HTML button nesting:** `SuggestionCardStrip` currently uses `<Button>` as the outer card wrapper; adding pill `<Button>`s inside `<Button>` is invalid HTML and breaks accessibility/click handling. Refactor the card outer wrapper to a `<div role="button" tabIndex={0}>` (handling `Enter`/`Space` or `onClick`) with inner pill `<Button>`s calling `e.stopPropagation()`.
- **IPC unavailable in unit tests:** Guard `window.api?.retrieval?.listModels` and `window.api?.bible?.hydrateCanonicalRefs` cleanly so unit tests and fallback environments do not throw.

### Test plan

- Unit test `detectMentionedTranslation` (`KJV`, `NIV`, `"King James"`, `"The Message"`, case-insensitivity, no false positives).
- Component test `SuggestionCardStrip` rendering translation pills, switching previewed translation without triggering `onAccept`, and accepting the card.
- Component/render test for `AudioSection` Retrieval Quality selector calling `setDesiredTier`.
- Run `npm run benchmark:retrieval`, `npm run typecheck`, `npm run lint`, and targeted Jest tests.

## Benchmark Results (`npm run benchmark:retrieval`)

Recorded from `npm run benchmark:retrieval` (`scripts/retrieval-benchmark/src/cli.ts`):

| Model / Corpus                           | `recallAt1` | `chunkCount` | `p95` (ms) | Notes                                                              |
| ---------------------------------------- | ----------- | ------------ | ---------- | ------------------------------------------------------------------ |
| `minilm-web-384`                         | `0.8375`    | `1200`       | `19.21`    | Single WEB baseline                                                |
| `minilm-kjv-384`                         | `0.9250`    | `1200`       | `22.52`    | Single KJV corpus                                                  |
| `minilm-para-384`                        | `0.8500`    | `1200`       | `13.40`    | Paraphrase corpus                                                  |
| `minilm-web-kjv-384`                     | `0.9375`    | `2400`       | `22.40`    | Multi-style WEB+KJV beats single WEB (`0.8375`) and KJV (`0.9250`) |
| `minilm-cross-translation`               | `0.8500`    | `1200`       | `17.43`    | Cross-translation recall                                           |
| `bge-web` (`Xenova/bge-small-en-v1.5`)   | `0.9250`    | `1200`       | `17.06`    | Bundled default `Balanced` tier                                    |
| `gemma-768` (`embeddinggemma-300m-ONNX`) | `0.9500`    | `327`        | `396.29`   | Optional `Accurate / Multilingual` tier                            |

Scale & footprint:

- `fullVerse31kInt8_128`: `p50 = 14.81 ms`, `p95 = 26.78 ms`, `3,968,000` bytes
- `semanticBytes`: `11,941,632` bytes (`translationsDoNotMultiplyVectors: true`, `100` installed translations)


## Implementation Review

### Iteration 1 (`0601bc90-c7d6-478a-aa8f-89d65405f509`)
- **Overall Verdict:** `CHANGES_REQUIRED`
- **Findings & Fixes Applied:**
  1. Documented `npm run benchmark:retrieval` exact-verse vs. paraphrase metrics in this log.
  2. Guarded `SuggestionCardStrip` outer card `onKeyDown` (`e.target !== e.currentTarget`) and pill `onKeyDown` (`e.stopPropagation()`), added `requestSeqRef` stale-response protection, and caught IPC errors cleanly.
  3. Tightened `detectMentionedTranslation` (`src/shared/liveSuggestions/translationMentions.ts`) so `AMP`, `MSG`, and `WEB` require uppercase or an explicit `Bible|Version|Translation` suffix, eliminating sermon false positives (`"the message of the cross"`, `"the web"`).
  4. Added `"Downloading..."` feedback and inline error display (`live-retrieval-quality-error`) in `AudioSection.tsx`, plus tests in `AudioSection.test.tsx`, `settingsSearch.test.ts`, `SuggestionCardStrip.test.tsx`, and `spokenTranslationMentions.test.ts`.

### Iteration 2 (`ef5ed82f-1ee4-4007-88c6-736792b7e355`)
- **Overall Verdict:** `PASS`
- **Quality Gates Verified:**
  - `npm run typecheck`: PASS (0 errors).
  - `npm run lint`: PASS (0 errors, 1 pre-existing warning in `src/renderer/src/App.tsx:904`).
  - `npx jest tests/unit/spokenTranslationMentions.test.ts tests/unit/components/SuggestionCardStrip.test.tsx tests/unit/components/AudioSection.test.tsx tests/unit/settingsSearch.test.ts --no-coverage`: PASS (4 suites, 35/35 tests passed).
- **Dimension Verdicts:** UX `PASS`, Correctness `PASS`, Edge cases `PASS`, Performance `PASS`, Testing `PASS`, Architecture `PASS`, Consistency `PASS`.

## Completion Summary

- **Retrieval Tier Settings UI (`src/renderer/src/components/settings/sections/AudioSection.tsx`, `settingsSearch.ts`):** Added the `Scripture search quality` selector (`Balanced — Instant Offline (Bundled)` vs. `Accurate / Multilingual — Optional Download`) using `UI-01` primitives and `UI-10` plain copy, wired to `window.api.retrieval.listModels`, `setDesiredTier`, and `installModel` with `"Downloading..."` and error states.
- **Translation Mention Detection & Pills (`src/shared/liveSuggestions/translationMentions.ts`, `SuggestionCardStrip.tsx`):** Added `detectMentionedTranslation()` with false-positive guards and rendered compact, keyboard-accessible translation preview pills on `SuggestionCardStrip` cards that re-hydrate via `window.api.bible.hydrateCanonicalRefs` without prematurely accepting the card.
- **Multi-Style Centroid Benchmark:** Recorded `npm run benchmark:retrieval` baseline metrics (`minilm-web-384` `0.8375`, `minilm-para-384` `0.8500`, `minilm-web-kjv-384` `0.9375`, `bge-web` `0.9250`, `gemma-768` `0.9500`).
