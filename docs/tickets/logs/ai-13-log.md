# AI-13 — Add VAD-Triggered Second-Pass Utterance Finalizer

## Design Review

**Date:** 2026-11-21  
**Verdict:** Proceed

### Blast radius

| Area                  | Files                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Models & Packaging    | `resources/models/asr/sherpa-onnx-whisper-tiny.en/` (`tiny.en-encoder.int8.onnx`, `tiny.en-decoder.int8.onnx`, `tiny.en-tokens.txt`), `electron-builder.yml` (already packages `resources/models/asr` → `models/asr`)                                                                                                                                                            |
| Second-Pass Finalizer | `src/main/transcription/whisperSecondPassFinalizer.ts` (new `WhisperSecondPassFinalizer` + `resolveWhisperSecondPassModelDir()` wrapping `sherpa-onnx-node` `OfflineRecognizer` with `whisper` config and graceful pass-through/null fallback when absent)                                                                                                                       |
| Dual-Pass Integration | `src/main/transcription/sherpaZipformerEngine.ts` (buffers gated utterance PCM up to `MAX_SEGMENT_SAMPLES`, runs second-pass `WhisperSecondPassFinalizer` on `isEndpoint` / `notifySpeechEnd`, falls back to Pass 1 Zipformer + `nonWordGuard` + `OnlinePunctuationService` if second-pass is unavailable or returns empty; clears segment buffer on `resetBuffer()` / `stop()`) |
| Tests                 | `tests/unit/transcription/whisperSecondPassFinalizer.test.ts` (new), `tests/unit/transcription/sherpaZipformerEngine.test.ts` (updated/extended for dual-pass mock + real `jfk.wav` benchmark)                                                                                                                                                                                   |

### Duplication check

- Reuse `sherpa-onnx-node`'s built-in `OfflineRecognizer` (`OfflineWhisperModelConfig`) rather than introducing a second native C++ addon (`whisper.cpp` node binding), avoiding Electron ABI rebuilds and matching `SherpaZipformerEngine` and `OnlinePunctuationService`.
- Reuse `TranscriptStabilizer` (`createStreamingDirectPolicy`) unchanged: Pass 1 `'partial'` updates `provisionalTail` in `< 300 ms`, and Pass 2 `'final'` replaces `provisionalTail` with the punctuated full-sentence Whisper commit in `committedText`.

### Interface proposal

1. **`WhisperSecondPassFinalizer` (`src/main/transcription/whisperSecondPassFinalizer.ts`):**
   - `resolveWhisperSecondPassModelDir(appPath?: string): string | null` checks `process.resourcesPath/models/asr/sherpa-onnx-whisper-tiny.en`, `appPath/resources/models/asr/...`, and `process.cwd()/resources/models/asr/...`.
   - `WhisperSecondPassFinalizer(modelDir?: string | null, sherpaModule?: SherpaOfflineAsrModule)`:
     - `isAvailable(): boolean`
     - `transcribe(samples: Float32Array, sampleRate?: number): string` — runs `OfflineRecognizer.createStream()` → `acceptWaveform()` → `decode()` → `getResult().text`, trimmed. Returns `''` on empty/too-short audio (`< 0.25 s`) or error.
2. **`SherpaZipformerEngine` (`src/main/transcription/sherpaZipformerEngine.ts`):**
   - Add optional `secondPass?: WhisperSecondPassFinalizer` on `SherpaZipformerEngineOptions`.
   - Accumulate utterance PCM chunks into `segmentChunks: Float32Array[]` (bounded by `MAX_SECOND_PASS_SAMPLES = 16000 * 30` = 30s).
   - On `isEndpoint` or `notifySpeechEnd()`: concatenate buffered segment PCM, invoke `this.secondPassFinalizer.transcribe(segmentPcm, sampleRate)` when available, and emit `'final'` with the second-pass result (or fall back to Pass 1 Zipformer `text` if second-pass is unavailable/empty). Always clear `segmentChunks` on endpoint, `notifySpeechEnd()`, `resetBuffer()`, and `stop()`.

### Edge cases & failure modes

- **Second-pass model absent in stripped/CI environment:** `WhisperSecondPassFinalizer` sets `available = false` and `SherpaZipformerEngine` falls back seamlessly to Pass 1 Zipformer + `nonWordGuard` + `OnlinePunctuationService`.
- **Very short/silent segments (`< 0.25 s`):** Skipped for second-pass to avoid Whisper hallucination on tiny clicks/breaths; falls back to Pass 1 text if any.
- **Long uninterrupted speech (`> 30 s`):** Segment buffer caps at `30 s` (`MAX_SECOND_PASS_SAMPLES`), keeping memory bounded.
- **Native decode error:** Caught in `transcribe()` and falls back to Pass 1 text without crashing the utility process.

### Test plan

- Unit test `whisperSecondPassFinalizer.test.ts`: model dir resolution, graceful unavailable fallback (`null`/empty dir), short-audio guard, mocked `OfflineRecognizer` transcription, and real `jfk.wav` decode + RTF check when model is present.
- Update/extend `sherpaZipformerEngine.test.ts`: verify mocked `secondPass` overrides Pass 1 `'final'` while keeping Pass 1 `'partial'`, fallback when `secondPass` returns `''`, and combined Pass 1 + Pass 2 `jfk.wav` RTF `< 0.50` / `< 1.0`.
- Run `npm run typecheck`, `npm run lint`, and `npx jest tests/unit/transcription/ --no-coverage`.

## Implementation Review

### Iteration 1 (`a382013c-5348-4026-8f0a-c05e19b9e3f7`)

- **Overall Verdict:** `PASS`
- **Quality Gates Verified:**
  - `npm run typecheck`: PASS (0 errors).
  - `npm run lint`: PASS (0 errors, 1 pre-existing warning in `src/renderer/src/App.tsx:904`).
  - `npx jest tests/unit/transcription/ --no-coverage`: PASS (15 passed, 1 skipped of 16 suites; 86 passed, 1 skipped of 87 tests).
- **Dimension Verdicts:** UX `PASS`, Correctness `PASS`, Edge cases `PASS`, Performance `PASS`, Testing `PASS`, Architecture `PASS`, Consistency `PASS`.

## Completion Summary

- **Second-Pass Whisper Finalizer (`src/main/transcription/whisperSecondPassFinalizer.ts`):**
  - Bundled `sherpa-onnx-whisper-tiny.en` (`tiny.en-encoder.int8.onnx`, `tiny.en-decoder.int8.onnx`, `tiny.en-tokens.txt`, ~103 MB total after removing redundant fp32/test files) under `resources/models/asr/` (already packaged by `electron-builder.yml`).
  - Implemented `WhisperSecondPassFinalizer` wrapping `sherpa-onnx-node` `OfflineRecognizer` (`OfflineWhisperModelConfig`), avoiding a separate `whisper.cpp` native addon and Electron ABI rebuilds. Degrades cleanly when model files are absent, skips `< 0.25 s` (`MIN_SECOND_PASS_SAMPLES = 4000`) clips, and catches native decode errors.
- **Dual-Pass Integration (`src/main/transcription/sherpaZipformerEngine.ts`):**
  - Pass 1 Zipformer continues emitting `< 300 ms` `'partial'` hypotheses while buffering utterance PCM up to `MAX_SECOND_PASS_SAMPLES` (`30 s`).
  - On `isEndpoint` or `notifySpeechEnd()`, `finalizeSegment` runs `WhisperSecondPassFinalizer.transcribe()` and emits the punctuated Whisper sentence as `'final'` (passing `applyPunctuation = false` so `OnlinePunctuationService` does not double-punctuate, while still running `cleanDisplayTranscriptWords` with the cached `allowlist`), falling back to Pass 1 Zipformer + `OnlinePunctuationService` if Pass 2 is unavailable or returns empty.
- **Tests:**
  - Added `tests/unit/transcription/whisperSecondPassFinalizer.test.ts` (model path resolution, unavailable fallback, short-audio guard, decode error recovery, real `jfk.wav` `< 0.5` RTF accuracy check).
  - Updated `tests/unit/transcription/sherpaZipformerEngine.test.ts` (mocked second-pass override + Pass 1 fallback, plus dual-pass `jfk.wav` verification).

### Post-Review Polish (in `versai-electron-ai` worktree)
- **Pass 1 / Pass 2 Bible-Book Reconciliation:** Added `reconcileDualPassText` (`src/main/transcription/whisperSecondPassFinalizer.ts`) and wired it into `SherpaZipformerEngine.finalizeSegment` so if Pass 1 hotworded Zipformer recognized a protected Bible book or context term (`>= 4` chars) that Pass 2 Whisper dropped or garbled, Pass 1 + `OnlinePunctuationService` is preserved instead of overwritten.
- **Non-Speech Tag Stripping & Latency Tuning:** Stripped Whisper bracketed/parenthesized non-speech tags (`(laughs)`, `(buzzer)`, `[MUSIC]`), capped `MAX_SECOND_PASS_SAMPLES` at `15 s`, scaled `numThreads` to `Math.min(4, Math.max(2, Math.floor(cpus().length / 2)))`, and lowered `rule2MinTrailingSilence` from `0.8` to `0.55`.
- **Follow-up Ticket:** Created `docs/tickets/ai-cleanup/ai-15.md` for spoken scripture format normalization, phonetic book aliases, and near-miss *"Did you mean...?"* suggestions.
- **Re-verified:** `npm run typecheck`, `npm run lint`, and `npx jest tests/unit/transcription/ --no-coverage` (15 passed, 1 skipped of 16 suites; 87 passed, 1 skipped of 88 tests).
