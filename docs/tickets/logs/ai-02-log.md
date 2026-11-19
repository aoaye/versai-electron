# AI-02 — Add Audio Anti-Aliasing Filter & Silero VAD Speech Gating

## Design Review

**Date:** 2026-11-19  
**Verdict:** Proceed

### Blast radius

| Area                        | Files                                                                                                                                                                                                                                                                                                                   |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dependencies & Models       | `package.json` (`sherpa-onnx-node` optionalDependency), `resources/models/vad/silero_vad.onnx`, `electron-builder.yml` (`extraResources` for `resources/models/vad`, `asarUnpack` for `node_modules/sherpa-onnx-*/**/*`)                                                                                                |
| Renderer Audio DSP          | `src/renderer/src/audio/audioCaptureService.ts` (`BiquadFilterNode` lowpass `7200 Hz`, `Q = 0.7071` when `audioProcessingEnabled` is true)                                                                                                                                                                              |
| Shared VAD Contract         | `src/shared/audioVad.ts` (`VadBackendId = 'silero' \| 'energy'`, pre-roll & Silero defaults)                                                                                                                                                                                                                            |
| Main Silero VAD & Gating    | `src/main/audio/sileroVad.ts` (new `SileroVad` implementing `VoiceActivityDetector` via `sherpa-onnx-node` `Vad` + `CircularBuffer` with `enableExternalBuffer = false`), `src/main/audio/vadPipeline.ts` (pre-roll ring buffer `300 ms`, true speech gating in `consumeFrame`, Silero-first with `EnergyVad` fallback) |
| Direct Audio Port Transport | `src/main/transcription/transcriptionHost.ts`, `src/main/transcription/utilityEntry.ts` (`MessageChannelMain` audio port from main to `transcriptionUtility` with fallback to `postMessage` in non-Electron tests)                                                                                                      |
| Tests                       | `tests/unit/audio/audioCaptureService.test.ts`, `tests/unit/audio/vadPipeline.test.ts`, `tests/unit/audio/sileroVad.test.ts`                                                                                                                                                                                            |

### Duplication check

- Reuse `VoiceActivityDetector` interface (`src/shared/audioVad.ts`) and `VadPipeline` (`src/main/audio/vadPipeline.ts`) so `LyricTrackingHost`, `TranscriptionHost`, and `audio:get-vad-snapshot` require zero IPC contract rewrites.
- Reuse `EnergyVad` as a deterministic fallback when `sherpa-onnx-node` or `silero_vad.onnx` is unavailable (e.g. unit tests or stripped environments).

### Interface proposal

1. **Renderer anti-aliasing (`AudioCaptureService.startSession`):**
   - When `options.processingEnabled !== false` and `typeof context.createBiquadFilter === 'function'`, create a `BiquadFilterNode` (`type = 'lowpass'`, `frequency.value = 7200`, `Q.value = 0.7071`) and route `source -> lowpass -> worklet`; otherwise route `source -> worklet` directly. Disconnect `lowpass` on `teardown()` / generation abort.
2. **Silero VAD (`src/main/audio/sileroVad.ts`):**
   - Implements `VoiceActivityDetector` (`id: 'silero'`).
   - Resolves `silero_vad.onnx` from `process.resourcesPath/models/vad/silero_vad.onnx` or `resources/models/vad/silero_vad.onnx`.
   - Configures `sherpa-onnx-node` `Vad` (`threshold` mapped from `sensitivity` around `0.28` default, `minSilenceDuration: 0.30`, `minSpeechDuration: 0.25`, `maxSpeechDuration: 18.0`, `windowSize: 512`, `sampleRate: 16000`) and `CircularBuffer` (`get(..., enableExternalBuffer = false)`).
   - Tracks `inSpeech` transitions from `vad.isDetected()` / `vad.front()` to emit accurate `speechStart` / `speechEnd` `VadEvent`s.
3. **Pre-roll & True Speech Gating (`src/main/audio/vadPipeline.ts`):**
   - When `config.enabled === false`: pass-through `pcm16` to `pcmListeners` (unchanged).
   - When `config.enabled === true`:
     - Maintain a `300 ms` (`4800` samples @ 16 kHz) pre-roll ring buffer while `!inSpeech`.
     - Suppress `pcmListeners` while `!inSpeech` (silence/ambient noise never reaches ASR).
     - On `speechStart`, flush the `300 ms` pre-roll buffer to `pcmListeners`, then forward `pcm16` for the active speech segment (including the closing `speechEnd` frame).
4. **Dedicated `MessageChannelMain` audio port (`TranscriptionHost` ↔ `utilityEntry.ts`):**
   - When `MessageChannelMain` is available on `electron` and `child.postMessage` supports transfers, transfer `port2` via `{ type: 'audio-port' }` and stream gated PCM `ArrayBuffer`s over `port1` directly to the utility process.

### Edge cases & failure modes

- **`sherpa-onnx-node` or `silero_vad.onnx` missing / failed load:** `VadPipeline` logs a warning and falls back cleanly to `EnergyVad` while still enforcing pre-roll + speech gating.
- **Jest / WebAudio mock environments without `createBiquadFilter`:** Guarded with `typeof context.createBiquadFilter === 'function'`.
- **Session reset / disable mid-speech:** `resetSession()` and `configure({ enabled: false })` clear the pre-roll buffer, emit synthetic `speechEnd` with `reason: 'reset' | 'disabled'` (ignored by `LyricTrackingCoordinator`), and reset the detector.
- **Pre-roll overlap:** When `speechStart` fires on `pcm16`, flush only samples buffered _prior_ to `pcm16` so `pcm16` is not duplicated to ASR.

### Test plan

- Unit test `AudioCaptureService` verifying `BiquadFilterNode` (`lowpass`, `7200 Hz`, `Q = 0.7071`) is connected when `processingEnabled: true` and bypassed when `processingEnabled: false`.
- Unit test `VadPipeline` verifying: (a) silence does NOT reach `pcmListeners` when VAD is enabled; (b) `speechStart` flushes `300 ms` pre-roll + current frame without duplication; (c) `VAD disabled` passes all frames through; (d) `speechEnd` / `speechStart` drive `LyricTrackingCoordinator` `INSTRUMENTAL` transitions.
- Unit test `SileroVad` against `resources/models/vad/silero_vad.onnx` (silence vs speech-like tone/buffer, reset, threshold mapping).
- Run `npm run typecheck`, `npm run lint`, and audio + lyricTracking Jest suites.

## Implementation Review

**Date:** 2026-11-19  
**Reviewer:** Independent `self` subagent (`47344eba`)  
**Verdict:** **PASS** across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`).

- `npm run typecheck`: PASS (`0` errors)
- `npm run lint`: PASS (`0` errors; 1 pre-existing warning in untouched `App.tsx`)
- `npm run build`: PASS (`electron-vite build` succeeded)
- `npx jest tests/unit/audio/ tests/unit/shared/energyVad.test.ts tests/unit/shared/lyricTrackingCoordinator.test.ts tests/unit/transcription/ --no-coverage`: PASS (`18 passed, 1 skipped`; `141 passed, 1 skipped` tests)

## Completion Summary

- **Renderer Anti-Aliasing:** Added a `7,200 Hz` (`Q = 0.7071`) `BiquadFilterNode` low-pass filter upstream of `PcmCaptureProcessor` in `src/renderer/src/audio/audioCaptureService.ts` when `processingEnabled` is true (bypassed when false, cleaned up on teardown/abort).
- **Silero VAD & `300 ms` Pre-Roll Gating:** Installed `sherpa-onnx-node` (`2.0.2`) and `resources/models/vad/silero_vad.onnx` (`643,854` bytes, packaged via `electron-builder.yml`). Implemented `SileroVad` (`src/main/audio/sileroVad.ts`) using `CircularBuffer` (`enableExternalBuffer: false`) and updated `VadPipeline` (`src/main/audio/vadPipeline.ts`) with a `300 ms` pre-roll ring buffer and true speech gating so silence never reaches ASR while `EnergyVad` remains a clean fallback.
- **Direct `MessageChannelMain` Audio Port:** Added `{ type: 'audio-port' }` in `utilityProtocol.ts`, `utilityEntry.ts`, `utilityProcessHost.ts`, and `TranscriptionHost.setupAudioPort()` to stream gated PCM directly to `transcriptionUtility` off the main control channel.
