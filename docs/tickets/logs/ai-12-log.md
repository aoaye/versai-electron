# AI-12 — Tune Zipformer Hotword Scores, Add Non-Word Guard & Online Punctuation

## Design Review

**Date:** 2026-11-21  
**Verdict:** Proceed

### Blast radius

| Area               | Files                                                                                                                                                                                                                                                                                                    |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Models & Packaging | `resources/models/punctuation/sherpa-onnx-online-punct-en-2024-08-06/` (`model.int8.onnx` + `bpe.vocab`), `electron-builder.yml` (`extraResources` for `resources/models/punctuation`)                                                                                                                   |
| Hotword Tuning     | `src/main/transcription/hotwords.ts` (`DEFAULT_BOOK_SCORE` `3.0` → `1.8`, `DEFAULT_CONTEXT_SCORE` `2.5` → `1.8`), `src/main/transcription/sherpaZipformerEngine.ts` (`hotwordsScore` `2.0` → `1.3`)                                                                                                      |
| Online Punctuation | `src/main/transcription/onlinePunctuation.ts` (new `OnlinePunctuationService` wrapping `sherpa-onnx-node` `OnlinePunctuation` with graceful no-op fallback if model absent), wired into `SherpaZipformerEngine` on `final` emissions (and/or `TranscriptStabilizer` on `streaming-direct` final commits) |
| Non-Word Guard     | `src/main/transcription/nonWordGuard.ts` (lightweight `< 1 ms` dictionary + Bible-vocabulary + common English lexicon check for display-only committed tokens to catch obvious impossible BPE fusions without mutating valid words or numbers)                                                           |
| Tests              | `tests/unit/transcription/hotwords.test.ts`, `tests/unit/transcription/onlinePunctuation.test.ts`, `tests/unit/transcription/nonWordGuard.test.ts`, `tests/unit/transcription/sherpaZipformerEngine.test.ts`                                                                                             |

### Duplication check

- Reuse `sherpa-onnx-node`'s built-in `OnlinePunctuation` class (`node_modules/sherpa-onnx-node/punctuation.js`) rather than adding a separate punctuation runtime.
- Reuse `DEFAULT_BOOK_NAMES` / `TranscriptionContext` vocabulary in the non-word guard's allowlist so Bible books and church terms are never flagged as non-words.

### Interface proposal

1. **Hotword Tuning:**
   - Reduce `DEFAULT_BOOK_SCORE` from `3.0` to `1.8` and `DEFAULT_CONTEXT_SCORE` from `2.5` to `1.8` in `src/main/transcription/hotwords.ts`.
   - Reduce `hotwordsScore` from `2.0` to `1.3` in `src/main/transcription/sherpaZipformerEngine.ts`.
2. **Online Punctuation (`src/main/transcription/onlinePunctuation.ts`):**
   - `resolveOnlinePunctuationModelDir()` checks `process.resourcesPath/models/punctuation/...` and `resources/models/punctuation/...`.
   - `OnlinePunctuationService.punctuate(text: string): string` runs `OnlinePunctuation.addPunct(text)` synchronously in `< 5 ms` inside the ASR utility process when `model.int8.onnx` is present, falling back to `text` unchanged if unavailable.
   - Wired on `'final'` emissions in `SherpaZipformerEngine.emit()` so partial streaming stays sub-300 ms and every finalized utterance gets proper punctuation & capitalization.
3. **Non-Word / Impossible-Fusion Guard (`src/main/transcription/nonWordGuard.ts`):**
   - `cleanDisplayTranscriptWords(text: string, allowlist?: ReadonlySet<string>): string` checks lowercase alphabetic tokens against a compact built-in English + Biblical allowlist + morphological suffix/prefix rules; only flags/splits obvious impossible multi-hyphen or gibberish BPE fusions or snaps unambiguous 1-edit/2-edit misses to high-frequency words, while leaving numbers, short words, and valid words untouched.

### Edge cases & failure modes

- **Punctuation model missing in stripped/test env:** `OnlinePunctuationService` degrades cleanly to a pass-through without throwing.
- **Empty/punctuation-only text:** `punctuate('')` returns `''` without calling native `addPunct`.
- **Valid rare words / Bible names:** `nonWordGuard` explicitly allowlists all 66 Bible books + active context terms so rare names (_Habakkuk_, _Philemon_, _Melchizedek_) are never altered.

### Test plan

- Update `hotwords.test.ts` for `1.8` scores.
- Unit test `onlinePunctuation.test.ts` (path resolution, graceful fallback, real `OnlinePunctuation` smoke test on lowercase unpunctuated sermon text).
- Unit test `nonWordGuard.test.ts` (preserves Bible names, numbers, valid words; cleans obvious BPE fusions).
- Run `npm run typecheck`, `npm run lint`, and transcription Jest suites.

## Implementation Review

### Iteration 1 (`504084b5-ab40-4a87-a20d-71745dbf21cf`)

- **Overall Verdict:** `CHANGES_REQUIRED`
- **Dimension Verdicts:** UX `CHANGES_REQUIRED`, Correctness `CHANGES_REQUIRED`, Edge cases `CHANGES_REQUIRED`, Performance `PASS`, Testing `CHANGES_REQUIRED`, Architecture `PASS`, Consistency `PASS`.
- **Findings & Fixes Applied:**
  1. `cleanDisplayTranscriptWords` (`src/main/transcription/nonWordGuard.ts`) previously applied 1-edit fuzzy snapping against a ~720-word list (`COMMON_MINISTRY_AND_ENGLISH_WORDS`), which would mutate valid English words/inflections (`prayed` → `prayer`, `pastors` → `pastor`, `spirits` → `spirit`) and strip hyphens from legitimate compounds (`word-for-word`). Replaced with explicit known non-word/BPE-garble rules (`KNOWN_PHRASE_REPLACEMENTS`), connector-safe multi-hyphen BPE collapse (`KNOWN_JOINED_WORDS` + `allowlist`), and negative preservation tests in `tests/unit/transcription/nonWordGuard.test.ts`.
  2. Cached `this.allowlist` in `SherpaZipformerEngine` on `start()` and `updateContext()` instead of rebuilding it on every `'final'` emission.

### Iteration 2 (`9fc03bdb-0f8d-4b73-b3a5-d3713d8de2d7`)

- **Overall Verdict:** `PASS`
- **Quality Gates Verified:**
  - `npm run typecheck`: PASS (0 errors).
  - `npm run lint`: PASS (0 errors, 1 pre-existing warning in `src/renderer/src/App.tsx:904`).
  - `npx jest tests/unit/transcription/ --no-coverage`: PASS (14 passed, 1 skipped of 15 suites; 81 passed, 1 skipped of 82 tests).
- **Dimension Verdicts:** UX `PASS`, Correctness `PASS`, Edge cases `PASS`, Performance `PASS`, Testing `PASS`, Architecture `PASS`, Consistency `PASS`.

## Completion Summary

- **Hotword Score Tuning:** Lowered `DEFAULT_BOOK_SCORE` (`3.0` → `1.8`) and `DEFAULT_CONTEXT_SCORE` (`2.5` → `1.8`) in `src/main/transcription/hotwords.ts`, and `hotwordsScore` (`2.0` → `1.3`) in `src/main/transcription/sherpaZipformerEngine.ts`, keeping all 66 Bible books intact while reducing false BPE subword pulls.
- **Online Punctuation:** Downloaded and trimmed `sherpa-onnx-online-punct-en-2024-08-06` (`bpe.vocab` + `model.int8.onnx`) into `resources/models/punctuation/`, added `extraResources` packaging in `electron-builder.yml`, and implemented `OnlinePunctuationService` (`src/main/transcription/onlinePunctuation.ts`) wired into `SherpaZipformerEngine.emit()` for `kind === 'final'` hypotheses with graceful pass-through fallback when model files are absent.
- **Non-Word Guard:** Added `cleanDisplayTranscriptWords` (`src/main/transcription/nonWordGuard.ts`) running before punctuation on finalized display text to repair known ASR/BPE garbles (`o-case-shun-al`, `truscruit`, `chancutra`, `trust gripts`, `scritpure`) and multi-hyphenated BPE splits matching `KNOWN_JOINED_WORDS` or the cached `bookNames` + `activeContext` allowlist while preserving valid English words, inflections, numbers, and hyphenated compounds (`word-for-word`).
- **Tests:** Updated `tests/unit/transcription/hotwords.test.ts` and `tests/unit/transcription/sherpaZipformerEngine.test.ts`; added `tests/unit/transcription/onlinePunctuation.test.ts` and `tests/unit/transcription/nonWordGuard.test.ts`.
