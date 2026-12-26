# VRS-365 Log

## Design Review (2026-12-26)

### Blast radius

- **New shared consumer helper:**
  - `src/renderer/src/audio/micConsumers.ts` — pure helpers `resolveActiveMicConsumers()`, `shouldKeepMicCaptureAlive()`, and `stopMicCaptureIfUnused()` used by all three consumers (`transcription`, `recording`, `timecode`/LTC) so none can silently kill another's stream or start another consumer.
- **Capture & consumer lifecycle:**
  - `src/renderer/src/audio/runLiveAudioCaptureCycle.ts` — keep the shared stream alive when `audioCaptureEnabled` is false if either recording OR LTC is active; reuse an already-running recording or LTC stream when transcription turns on (no second `getUserMedia` gap).
  - `src/renderer/src/hooks/useTimeCodeIngest.ts` — allow LTC to start/reuse the shared `audioCaptureService` stream independently of `audioCaptureEnabled` (with `liveCaptureEnabled: Boolean(audioCaptureEnabled)` so transcription is never started silently), and stop capture on teardown only when no other consumer remains.
  - `src/renderer/src/stores/serviceRecordingStore.ts` — replace ad-hoc `!useSettingsStore.getState().audioCaptureEnabled` teardown checks with `!shouldKeepMicCaptureAlive()` so stopping recording preserves LTC when active.
  - `src/renderer/src/hooks/useLiveAudioCapture.ts` — keep `devicechange` reconnect aware of all active consumers.
- **Explicit UI indicator & controls:**
  - `src/renderer/src/components/workspace/TitleBar.tsx` — show `titlebar-mic-active-indicator` whenever _any_ microphone consumer is active (transcription, recording, or audio timecode), with a compact `Popover` listing active consumers, whether audio/text is being saved (respecting retention setting), per-consumer **Stop** controls, and a **Show/Hide Transcript** action.
- **Tests:**
  - `tests/unit/audio/micConsumers.test.ts` (new) — tests consumer resolution, retention labeling, `shouldKeepMicCaptureAlive`, and start/stop ordering across all three consumers without opening a second stream or starting another consumer silently.
  - `tests/unit/audio/runLiveAudioCaptureCycle.test.ts` (if present) / `tests/unit/components/TitleBarMicPopover.test.tsx` (new) — verify TitleBar indicator shows for recording/LTC-only, lists save state accurately, and triggers individual stop callbacks.

### Duplication check

- Reuses the single existing `AudioCaptureService` (`MediaStream` + `AudioWorkletNode`) and its three existing taps (`liveCaptureEnabled`, `recordingEnabled`, `ltcChannelIndex`). Zero new capture streams or audio pipelines.
- Reuses existing `useAudioCaptureStore`, `useServiceRecordingStore`, `useSettingsStore`, and UI `Popover` / `Button` primitives.

### Edge cases & failure modes

- **Starting recording or LTC with transcription off:** opens the shared stream with `liveCaptureEnabled: false`; no audio frames are sent to ASR/VAD and no transcript/suggestions are generated.
- **Joining transcription mid-recording / mid-LTC:** reuses the active `MediaStream` and flips `liveCaptureEnabled: true` without reopening `getUserMedia` (continuous recording samples and monotonic timestamps preserved).
- **Stopping one consumer while another runs:** disables only that consumer's tap; `shouldKeepMicCaptureAlive()` keeps the shared stream open.
- **Stopping the last consumer:** calls `audioCaptureService.stop()` immediately and clears `isCapturing` / level meter.
- **Hiding Transcript panel:** does not affect any consumer; indicator in TitleBar stays visible.
- **Strict `ltcAudioDeviceId` mismatch:** LTC marks `DISCONNECTED` and does NOT open a second capture stream or steal the active input device from transcription/recording.
- **Disabled retention:** TitleBar popover explicitly labels transcription as `"Not saving text"` when transcript persistence/retention is off.

### Test plan

- Run `npm run typecheck`, `eslint` on all touched files, and targeted Jest suites (`micConsumers.test.ts`, `TitleBarMicPopover.test.tsx`, `useTimeCodeIngest` / `serviceRecordingStore` / `runLiveAudioCaptureCycle` tests).
- Run fresh independent read-only implementation review before pushing/opening PR.

## Implementation Review

### Pass 1 (2026-12-26) — `CHANGES_REQUIRED`

Fresh independent read-only review (`research` subagent `133d752a-7ec0-4424-bf3f-3dd6c04d3910`):

- Flagged `TitleBar.tsx` passing raw `ltcEnabled` instead of `isLtcConsumerEligible(...)`.
- Flagged `useTimeCodeIngest.ts` keeping `audioCaptureEnabled` / `isCapturing` in the LTC effect dependency array (interrupting LTC on transcription toggle) and stale JSDoc comment.
- Flagged `audioCaptureService.ts` `stopIfGeneration()` and `runLiveAudioCaptureCycle.ts` cancelled/error paths ignoring active LTC.
- Flagged missing `devicechange` recovery for LTC-only sessions in `useLiveAudioCapture.ts`.
- Requested direct unit tests for `runLiveAudioCaptureCycle.ts` and `useTimeCodeIngest.ts`, plus `- ### VRS-365` prefix cleanup in `docs/tickets/vrs-master`.

### Pass 2 (2026-12-26) — `CHANGES_REQUIRED`

Fresh independent read-only review (`research` subagent `f836b592-14b5-4714-9361-1f28e2519c8d`):

- Flagged startup race where `runLiveAudioCaptureCycle.ts` did not await `audioCaptureService.waitForPendingStart()` when `isOpening` is true.
- Flagged `useLiveAudioCapture.ts` `devicechange` recovery still needing LTC-only handling (`liveCaptureEnabled: false`).
- Minor a11y note: pass `aria-label={consumer.stopLabel}` to per-consumer `Stop` buttons in `TitleBar.tsx`.

Fixes applied after Pass 2:

- Added `isOpening` / `waitForPendingStart()` handling + stream reuse in `src/renderer/src/audio/runLiveAudioCaptureCycle.ts` and regression test in `tests/unit/audio/runLiveAudioCaptureCycle.test.ts`.
- Added LTC-only `devicechange` reconnect (`liveCaptureEnabled: false` + `setLtcChannelIndex`) in `src/renderer/src/hooks/useLiveAudioCapture.ts`.
- Added `aria-label={consumer.stopLabel}` on per-consumer `Stop` buttons in `src/renderer/src/components/workspace/TitleBar.tsx`.

### Pass 3 (2026-12-26) — `PASS`

Fresh independent read-only review (`research` subagent `b8e1a588-6d79-486b-948b-b49133c586da`):

- **UX:** PASS
- **Correctness:** PASS
- **Edge cases:** PASS
- **Performance:** PASS
- **Testing:** PASS
- **Architecture:** PASS
- **Consistency:** PASS

Non-blocking minor notes recorded:

1. `useLiveAudioCapture.ts:147`: after async `start()` resolves on LTC-only `devicechange`, re-check `isLtcConsumerEligible(...)` rather than only `ltcEnabled`.
2. Dedicated unit tests for the `devicechange` LTC-only reconnect branch and end-to-end sample/timestamp monotonicity were not added in this diff (stream reuse is verified via unit tests ensuring `start()` is not reopened).

## Completion Summary

Separated microphone consumers (`transcription`, `recording`, `timecode`/LTC) on the single shared `AudioCaptureService` stream and made microphone usage, save/retention state, and per-consumer stop controls explicit in the title bar:

- Added `src/renderer/src/audio/micConsumers.ts` (`isLtcConsumerEligible`, `resolveActiveMicConsumers`, `shouldKeepMicCaptureAlive`).
- Updated `src/renderer/src/audio/audioCaptureService.ts` (`stopIfGeneration` guards active LTC as well as recording).
- Updated `src/renderer/src/audio/runLiveAudioCaptureCycle.ts` (preserves/reuses stream for recording and LTC, awaits `waitForPendingStart()` when `isOpening`, never stops active LTC on cancelled/failed transcription start).
- Updated `src/renderer/src/hooks/useTimeCodeIngest.ts` (LTC starts/reuses shared stream independently with `liveCaptureEnabled: false`, stays attached across transcription toggles, respects strict `ltcAudioDeviceId` filter, stops stream only when last consumer stops).
- Updated `src/renderer/src/hooks/useLiveAudioCapture.ts` (LTC-only `devicechange` recovery with `liveCaptureEnabled: false`).
- Updated `src/renderer/src/stores/serviceRecordingStore.ts` (uses `shouldKeepMicCaptureAlive({ recordingActive: false })` on all teardown paths).
- Updated `src/renderer/src/components/workspace/TitleBar.tsx` (indicator visible when any consumer is active, consumer count badge, popover listing active consumers, retention/saving summaries, and accessible per-consumer `Stop` controls while keeping `titlebar-mic-active-indicator` toggle behavior intact).
- Verified with `eslint` (0 errors), `npm run typecheck` (exit 0), and Jest (`6/6` suites, `31/31` tests passed).
