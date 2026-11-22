# AI-05 — Add Intuitive Input Channel Mode (Mono / Left / Right) for Interpreter Setups

## Design Review

**Date:** 2026-11-22  
**Verdict:** Proceed

### Blast radius

| Area | Files |
| --- | --- |
| Shared Types & Helpers | `src/shared/audioCapture.ts` (`InputChannelMode`, `DEFAULT_INPUT_CHANNEL_MODE`, `normalizeInputChannelMode`), `src/shared/types.ts` (`AppSettings.audioChannelMode?`) |
| Audio Worklet & Capture Service | `src/renderer/src/audio/pcmCaptureProcessor.js`, `src/renderer/src/audio/audioCaptureService.ts`, `src/renderer/src/hooks/useLiveAudioCapture.ts` |
| Settings Store & UI | `src/renderer/src/stores/settingsStore.ts`, `src/renderer/src/components/settings/sections/AudioSection.tsx`, `src/renderer/src/components/settings/settingsSearch.ts` |
| Tests | `tests/unit/audio/pcmCaptureProcessor.test.ts` (new), `tests/unit/components/AudioSection.test.tsx`, `tests/unit/settingsSearch.test.ts` |

### Duplication check

- Follow the exact `AudioWorklet` port-message pattern already used by `recordingEnabled` and `ltcChannelIndex` in `pcmCaptureProcessor.js:24-33` and `audioCaptureService.ts:277-289, 464-469`.

### Interface proposal

1. `InputChannelMode = 'mono-mix' | 'left-only' | 'right-only'` in `src/shared/audioCapture.ts`.
2. `PcmCaptureProcessor` (`src/renderer/src/audio/pcmCaptureProcessor.js`):
   - Accepts `{ channelMode }` on `this.port.onmessage`.
   - `'left-only'` copies `channels[0]` directly without mixing `channels[1]`.
   - `'right-only'` copies `channels[1]` when `channelCount >= 2` (or falls back to `channels[0]` on mono hardware) without mixing the other channel.
   - `'mono-mix'` (default) averages all input channels as before.
3. `AudioCaptureService.setChannelMode(mode: InputChannelMode)` forwards `{ channelMode }` to the active worklet and re-applies it when a new worklet starts.
4. `AudioSection.tsx` renders `<SettingsRow id="live-audio-channel-mode">` only when the active/selected device reports `topology.channelCount > 1` or `audioChannelMode !== 'mono-mix'`, keeping mono single-mic users free of visual clutter.

### Edge cases & failure modes

- **Mono device with `'right-only'` selected:** Falls back to `channels[0]` in `pcmCaptureProcessor.js` rather than emitting total silence.
- **Invalid/unknown stored setting:** `normalizeInputChannelMode` coerces unknown values to `'mono-mix'`.
- **Settings snapshot compatibility:** `audioChannelMode` is optional on `AppSettings` (`undefined` treated as `'mono-mix'`), preserving `DEFAULT_APP_SETTINGS` in `tests/unit/store.test.ts`.

### Test plan

- Unit test `pcmCaptureProcessor.js` directly (evaluating the `AudioWorkletProcessor` class with a mock `AudioWorkletProcessor` base) for `'mono-mix'`, `'left-only'`, `'right-only'`, and mono fallback.
- Component test `AudioSection.tsx`: hidden for mono/default device when `'mono-mix'`, visible for stereo device (`channelCount: 2`), updates `audioChannelMode`.
- Unit test `settingsSearch.ts` for `'live-audio-channel-mode'`.
- Run `npm run typecheck`, `npm run lint`, and targeted Jest suites in `..\versai-electron-ai`.


## Implementation Review

### Iteration 1 (`b2de9962-7c94-4ba0-9e61-4e3f06ba3007`)
- **Overall Verdict:** `PASS`
- **Quality Gates Verified:**
  - `npm run typecheck`: PASS (0 errors).
  - `npm run lint`: PASS (0 errors, 1 pre-existing warning in `src/renderer/src/App.tsx:905`).
  - `npx jest tests/unit/audio/pcmCaptureProcessor.test.ts tests/unit/components/AudioSection.test.tsx tests/unit/settingsSearch.test.ts tests/unit/store.test.ts --no-coverage`: PASS (4 suites, 49/49 tests passed).
- **Dimension Verdicts:** UX `PASS`, Correctness `PASS`, Edge cases `PASS`, Performance `PASS`, Testing `PASS`, Architecture `PASS`, Consistency `PASS`.

## Completion Summary

- **Shared Channel Mode Types & Persistence (`src/shared/audioCapture.ts`, `src/shared/types.ts`, `src/renderer/src/stores/settingsStore.ts`):** Added `InputChannelMode = 'mono-mix' | 'left-only' | 'right-only'`, `DEFAULT_INPUT_CHANNEL_MODE`, `normalizeInputChannelMode()`, and optional `AppSettings.audioChannelMode` persisted in `settingsStore`.
- **Worklet Isolation & Live Sync (`src/renderer/src/audio/pcmCaptureProcessor.js`, `audioCaptureService.ts`, `useLiveAudioCapture.ts`):** Extended `PcmCaptureProcessor` to isolate `channels[0]` (`left-only`) or `channels[1]` (`right-only`, falling back to `channels[0]` on mono hardware) without mixing the other channel, wired `AudioCaptureService.setChannelMode()` across worklet startup and live updates, and synced from `useLiveAudioCapture`.
- **Settings UI (`src/renderer/src/components/settings/sections/AudioSection.tsx`, `settingsSearch.ts`):** Added the `Input channel` selector (`All Channels (Standard)`, `Left Channel Only (Ch 1)`, `Right Channel Only (Ch 2)`) using `UI-01` primitives and `UI-10` plain copy, shown only for multichannel devices (`channelCount > 1`) or when a non-default channel mode is active.
- **Tests:** Added `tests/unit/audio/pcmCaptureProcessor.test.ts` and updated `tests/unit/components/AudioSection.test.tsx` and `tests/unit/settingsSearch.test.ts`.
