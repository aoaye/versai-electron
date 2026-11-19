# AI-03 — Pivot Live English ASR to Streaming Zipformer (`sherpa-onnx`) with Bible Hotwords

## Design Review

**Date:** 2026-11-19  
**Verdict:** Proceed

### Blast radius

| Area                        | Files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Models & Packaging          | `resources/models/asr/sherpa-onnx-streaming-zipformer-en-2023-06-26/` (`int8` encoder/decoder/joiner + `tokens.txt` + `bpe.vocab`), `electron-builder.yml` (`extraResources` for `resources/models/asr`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Shared Contracts & Profiles | `src/shared/transcription.ts` (`LIVE_TRANSCRIPTION_BACKENDS = ['zipformer-en', 'moonshine-base']`, remove `whisper-tiny-en`), `src/shared/transcription/liveAsrProfiles.ts` (`DEFAULT_LIVE_ASR_PROFILE_ID = 'zipformer-en-streaming-v1'`, `'streaming-incremental'` hypothesis contract), `src/shared/transcriptStabilization.ts` (`StabilizationPolicyId` includes `'streaming-direct'`)                                                                                                                                                                                                                                                                                      |
| Settings & UI Wiring        | `src/main/store.ts`, `src/shared/types.ts`, `src/renderer/src/stores/settingsStore.ts`, `src/renderer/src/hooks/useLiveTranscription.ts`, `src/renderer/src/components/settings/sections/AudioSection.tsx` (update default backend to `'zipformer-en'` and remove `whisper-tiny-en`)                                                                                                                                                                                                                                                                                                                                                                                           |
| IPC Schema                  | `src/main/ipc/handlers/transcription.ts` (`configSchema` preserves `profileId`, `hypothesisContract`, `stabilizationPolicyId`, `consumerTier`, `retrievalDelayMs`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Main / Utility ASR Engine   | `src/main/transcription/sherpaZipformerEngine.ts` (new `StreamingZipformerEngine` using `sherpa-onnx-node` `OnlineRecognizer` + `OnlineStream`, `modified_beam_search`, `bpe.vocab`, dynamic `hotwordsFile`), `src/main/transcription/hotwords.ts` (builds `hotwords.txt` from `TranscriptionContextStack` + all 66 Bible books), `src/main/transcription/utilityEntry.ts` (selects `StreamingZipformerEngine` for `'zipformer-en-sherpa'` and keeps cold-start model load outside `scheduleMl`), `src/main/transcription/policies/streamingDirect.ts` & `src/main/transcription/transcriptStabilizer.ts` (`'streaming-direct'` stabilization for frame-synchronous streaming) |
| Tests                       | `tests/unit/transcription/sherpaZipformerEngine.test.ts`, `tests/unit/transcription/hotwords.test.ts`, `tests/unit/transcription/liveAsrProfiles.test.ts`, `tests/unit/transcription/transcriptStabilizer.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

### Duplication check

- Reuse `TranscriptionContextStack` (`src/main/transcription/transcriptionContextStack.ts`) and `listBookDisplayNames()` (`src/shared/scripture/`) to populate `hotwords.txt` rather than hardcoding a second Bible-book list.
- Reuse `TranscriptStabilizer` and `TranscriptionHost` (`MessageChannelMain` audio port from `AI-02`) rather than building a second IPC stream.

### Interface proposal

1. **Default Backend & Profile (`src/shared/transcription.ts`, `liveAsrProfiles.ts`):**
   - `LIVE_TRANSCRIPTION_BACKENDS = ['zipformer-en', 'moonshine-base']` (removing `whisper-tiny-en` which failed RTF at `1.13`).
   - `DEFAULT_LIVE_ASR_PROFILE_ID = 'zipformer-en-streaming-v1'` (`backendId: 'zipformer-en-sherpa'`, `windowMs: 250`, `hopMs: 160`, `hypothesisContract: 'streaming-incremental'`, `stabilizationPolicyId: 'streaming-direct'`).
2. **Hotword Builder (`src/main/transcription/hotwords.ts`):**
   - `formatHotwordsFile(context: TranscriptionContext)`: formats uppercase phrases (`HABAKKUK :3.5`, `PHILEMON :3.5`, `PHILIPPIANS :3.0`, etc., plus active agenda/song/sermon terms) into a temp/userData `hotwords.txt` file for `OnlineRecognizer`.
   - When `updateContext(context)` is called while running, regenerates `hotwords.txt` and recreates the `OnlineRecognizer` / `OnlineStream` cleanly if the hotwords hash changed.
3. **`StreamingZipformerEngine` (`src/main/transcription/sherpaZipformerEngine.ts`):**
   - Wraps `sherpa-onnx-node` `OnlineRecognizer` (`int8` transducer, `modelingUnit: 'bpe'`, `bpeVocab`, `decodingMethod: 'modified_beam_search'`, `maxActivePaths: 4`, `enableEndpoint: true`, `hotwordsFile`, `hotwordsScore: 2.0`).
   - `pushAudio(float32)` feeds `stream.acceptWaveform({ samples, sampleRate: 16000 })`, drains `while (recognizer.isReady(stream)) recognizer.decode(stream)`, and emits `'partial'` hypotheses whenever `recognizer.getResult(stream).text` changes (`< 300 ms`), and `'final'` + `recognizer.reset(stream)` on `recognizer.isEndpoint(stream)` or `notifySpeechEnd()`.
4. **`streamingDirect` Stabilization (`src/main/transcription/policies/streamingDirect.ts`):**
   - Appends `'final'` segments into `committedText` and exposes `'partial'` text directly as `provisionalTail` without waiting for two-hop `LocalAgreement-2` convergence.
5. **Cold-start lock & IPC schema fixes:**
   - `utilityEntry.ts`: `start` loads `StreamingZipformerEngine` outside `withHostMlLock` (no 120s ML lock freeze on startup).
   - `src/main/ipc/handlers/transcription.ts`: `configSchema` accepts `profileId`, `hypothesisContract`, `stabilizationPolicyId`, `consumerTier`, `retrievalDelayMs`.

### Edge cases & failure modes

- **Model files missing in stripped/test environment:** `resolveZipformerModelDir()` returns `null` and `start()` throws a clear, honest error (`Zipformer ASR model files not found`).
- **Context updates mid-utterance:** Only rebuild `OnlineRecognizer` when the hotwords content hash actually changes; preserve thread safety by serializing inside the utility process.
- **Empty/blank decoder output on noise:** Deduplicate identical consecutive `partial` strings and skip empty `final` emissions.
- **Existing `moonshine-base` fallback:** Keep `MoonshineTransformersEngine` selectable as secondary backend so existing `moonshine` unit tests and fallback paths remain intact.

### Test plan

- Unit tests for `hotwords.ts` (Bible book uppercasing/scoring, deduplication, `TranscriptionContext` merging).
- Unit tests for `streamingDirect.ts` + `TranscriptStabilizer` (`partial` tail updates, `final` commits, `reset()`).
- Unit tests for `SherpaZipformerEngine` (mocked `OnlineRecognizer` + real `int8` model load/decode smoke test + latency/RTF measurement on `scripts/transcribe-spike/fixtures/speech/jfk.wav` if present).
- Run `npm run typecheck`, `npm run lint`, and transcription + settings Jest suites.

## Implementation Review — Iteration 1

**Date:** 2026-11-19  
**Reviewer:** Independent `self` subagent (`4ae3ce2f`)  
**Verdict:** `CHANGES_REQUIRED`

- **Passed (2/7):** `UX`, `Architecture`.
- **Finding 1 (Correctness & Consistency):** `TranscriptionHost.start()` still defaulted `backendId` to `MOONSHINE_BASE_BACKEND_ID` instead of `ZIPFORMER_EN_BACKEND_ID`.
  - **Fix:** Updated `src/main/transcription/transcriptionHost.ts` to default to `ZIPFORMER_EN_BACKEND_ID`.
- **Finding 2 (Edge cases):** `SherpaZipformerEngine.updateContext()` rebuilt the recognizer mid-utterance without flushing pending `lastPartial`.
  - **Fix:** Added `if (this.lastPartial) this.notifySpeechEnd()` before `rebuildRecognizer()` in `sherpaZipformerEngine.ts`.
- **Finding 3 (Performance):** `TranscriptionHost` sent `forwardContext()` after `start()`, causing `OnlineRecognizer` (~72.6 MB) to load twice on cold start when initial context was non-empty.
  - **Fix:** Passed initial `context` in `{ type: 'start', config, context }` (`utilityProtocol.ts`, `utilityEntry.ts`, `transcriptionHost.ts`) and called `updateContext` before `start()` so `OnlineRecognizer` loads once.
- **Finding 4 (Testing):** Missing unit tests for `streamingDirect.ts` / `TranscriptStabilizer.setPolicy` and `AudioSection` backend options.
  - **Fix:** Added `streaming-direct` + `setPolicy` tests to `transcriptStabilizer.test.ts` and `AudioSection` backend selector assertions to `AudioSection.test.tsx`.

## Implementation Review — Iteration 2

**Date:** 2026-11-19  
**Reviewer:** Independent `self` subagent (`5859b71c`)  
**Verdict:** **PASS** across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`).

- `npm run typecheck`: PASS (`0` errors)
- `npm run lint`: PASS (`0` errors; 1 pre-existing warning in untouched `App.tsx`)
- `npm run build`: PASS (`electron-vite build` succeeded)
- `npx jest tests/unit/transcription/ tests/unit/components/AudioSection.test.tsx --no-coverage`: PASS (`13 passed, 1 skipped`; `85 passed, 1 skipped` tests)

## Completion Summary

- **Post-review hotfix (live transcript load error):** An operator saw `Load model ... moonshine-base-ONNX\onnx\decoder_model_merged.onnx failed:system error number 13`. Cause: persisted settings still held the old `moonshine-base` default, and its `userData` cache copy was corrupt/partial. Fixes: one-shot settings migration to `zipformer-en` (`liveAsrDefaultMigrated` in `src/main/store.ts`, `src/shared/types.ts`); Moonshine now purges only its own `userData/models/transformers/<model>` folder and retries once on a corrupt-load error (`purgeTransformersModelCache` / `isCorruptModelLoadError` in `src/main/ml/huggingfaceTransformers.ts`, wired in `moonshineTransformersEngine.ts`); tests in `tests/unit/retrieval/transformersCachePurge.test.ts`. The real-audio unit test now asserts `RTF < 1` (it flaked at 0.53 under parallel load; the isolated benchmark remains 0.133).

- **Streaming Zipformer ASR (`sherpa-onnx`):** Added `SherpaZipformerEngine` (`src/main/transcription/sherpaZipformerEngine.ts`) and bundled `resources/models/asr/sherpa-onnx-streaming-zipformer-en-2023-06-26/` (`int8` encoder/decoder/joiner, `tokens.txt`, `bpe.vocab`, `bpe.model`), packaged via `electron-builder.yml`. Benchmarked on `jfk.wav` at `RTF 0.133`, `firstTokenMs: 227 ms` with `AMERICANS` boosted via `hotwordsFile`.
- **Bible Hotwords & Context Wiring:** Added `src/main/transcription/hotwords.ts` to format all 66 Bible books + `TranscriptionContextStack` terms into `hotwords.txt` (`modified_beam_search`, `bpeVocab`), passing initial context in `start` to avoid double-loading ONNX models and flushing pending partials before hotword rebuilds.
- **Direct Streaming Stabilization & Profile Defaults:** Added `createStreamingDirectPolicy()` (`src/main/transcription/policies/streamingDirect.ts`), `TranscriptStabilizer.setPolicy()`, `DEFAULT_LIVE_ASR_PROFILE_ID = 'zipformer-en-streaming-v1'`, and updated `LIVE_TRANSCRIPTION_BACKENDS`, `AudioSection.tsx`, `useLiveTranscription.ts`, `settingsStore.ts`, `store.ts`, `configSchema` (`handlers/transcription.ts`), and `profile-gates.v1.json` (removing `whisper-tiny-en`). Cold-start loading in `utilityEntry.ts` now runs outside `withHostMlLock`.
