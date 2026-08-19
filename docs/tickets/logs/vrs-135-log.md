# VRS-135 — Add audio capture, device selection, and level metering

**Ticket:** VRS-135
**Epic:** 28 — Live Audio & Transcription
**Status:** In review
**Opened:** 2026-08-18

## Design Review

**Date:** 2026-08-18
**Tree:** `vrs-135` from `main` at `99dc224` (VRS-104 merged; VRS-134 decisions on Moonshine tiny / 16 kHz / utility-process placement)
**Verdict:** **Proceed as scoped.** One concern (live capture + bounded PCM queue + settings). Do not split. Do not pull VRS-136, VRS-137, VRS-139, VRS-141, or VRS-148.

### Blast radius

| Module                                                                                                                                          | Why                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **New** `src/shared/audioCapture.ts`                                                                                                            | Sample rate, queue capacity, device/stats/frame types                                          |
| **New** `src/shared/audioPcm.ts`                                                                                                                | Downsample, Float32→PCM16, RMS — unit tested, not worklet-only                                 |
| **New** `src/shared/dropOldestPcmQueue.ts`                                                                                                      | Production drop-oldest queue (do **not** import spike `scripts/transcribe-spike/src/queue.ts`) |
| `src/shared/types.ts`                                                                                                                           | `AppSettings` audio fields; re-export `VersaiAudioApi`                                         |
| `src/shared/ipc/versaiApi.ts`                                                                                                                   | `VersaiAudioApi` on `VersaiAPI`                                                                |
| `src/shared/diagnostics.ts`                                                                                                                     | `LogArea` gains `'audio'`                                                                      |
| `src/main/store.ts`                                                                                                                             | Defaults for capture enabled / device / processing                                             |
| **New** `src/main/audio/audioCaptureGateway.ts`                                                                                                 | Main-process queue, pause, `droppedFrames`                                                     |
| **New** `src/main/audio/mediaPermissions.ts`                                                                                                    | Operator-window microphone allow; deny camera and output windows                               |
| **New** `src/main/ipc/handlers/audio.ts`                                                                                                        | `audio:push-frame` (send), `audio:get-stats`, `audio:set-consumer-paused`                      |
| `src/main/ipc/registerIpcHandlers.ts`                                                                                                           | Register audio handlers                                                                        |
| `src/main/ipc/schemas.ts`                                                                                                                       | Zod for pause flag                                                                             |
| `src/main/windowManager.ts`                                                                                                                     | Install media permission handler on main window                                                |
| `src/main/diagnostics/ipc.ts`                                                                                                                   | Accept `audio` log area                                                                        |
| `src/preload/index.ts`                                                                                                                          | Typed `api.audio`                                                                              |
| **New** `src/renderer/src/audio/pcmCaptureProcessor.js`                                                                                         | AudioWorklet: RMS + native-rate Float32 frames                                                 |
| **New** `src/renderer/src/audio/audioCaptureService.ts`                                                                                         | `getUserMedia`, worklet, downsample/PCM16, IPC push                                            |
| **New** `src/renderer/src/stores/audioCaptureStore.ts`                                                                                          | Renderer-only level / devices / error (not persisted)                                          |
| **New** `src/renderer/src/hooks/useLiveAudioCapture.ts`                                                                                         | Start/stop from settings; throttle meter to UI                                                 |
| `src/renderer/src/App.tsx`                                                                                                                      | Call the hook in the operator window only                                                      |
| `src/renderer/src/stores/settingsStore.ts`                                                                                                      | Persist audio settings                                                                         |
| **New** `src/renderer/src/components/settings/sections/AudioSection.tsx`                                                                        | Enable, device picker, meter, processing toggle                                                |
| **New** `src/renderer/src/components/settings/LevelMeter.tsx`                                                                                   | Presentational meter                                                                           |
| `src/renderer/src/components/settings/SettingsHub.tsx`                                                                                          | New Live Audio section                                                                         |
| `src/renderer/src/components/settings/settingsSearch.ts`                                                                                        | Search index rows                                                                              |
| Tests under `tests/unit/shared`, `tests/unit/audio`, `tests/unit/components`, `tests/unit/ipc`, `settingsSearch.test.ts`, `ipcHandlers.test.ts` | Queue bounds, PCM, gateway pause, UI, IPC registration                                         |

**Must not touch:** `scripts/transcribe-spike/` (throwaway). No `TranscriptionEngine`, VAD, recording, or live transcript panel. No work on audience/stage/stream renderers.

### Duplication check

- Spike `DropOldestPcmQueue` is Float32 and lives under `scripts/`. **Reimplement** PCM16 production queue in `src/shared`; do not import the spike.
- No `getUserMedia` / AudioWorklet / enumerateDevices code exists.
- Settings Hub section chrome already exists — add a section, do not invent a second settings surface.
- Level meter is new; do not overload Diagnostics (VRS-148 owns drop-counter UI).
- Feature flags stay build-time (`src/main/config.ts`). Runtime enablement is `audioCaptureEnabled` in settings.

### Interface proposal

**Settings (persisted):**

- `audioCaptureEnabled: boolean` — default `false` (no mic until the operator opts in). Disabling stops capture without touching models (none installed yet; the invariant is stop-tracks, not model uninstall).
- `audioInputDeviceId: string` — empty string means the default input.
- `audioProcessingEnabled: boolean` — default `true` (echo cancellation, noise suppression, AGC). `false` for clean mixer / USB interface feeds.

**Capture:**

- Renderer `AudioCaptureService` uses `getUserMedia` + AudioWorklet.
- Native-rate Float32 from the worklet; renderer downsamples to **16 kHz mono PCM16** (Moonshine / VRS-134) then `ipcRenderer.send('audio:push-frame')`.
- RMS computed in the worklet; UI updates throttled (~10 Hz), never on the output render path.

**Main queue:**

- Capacity **2000 ms** at 16 kHz (32 000 samples). Drop-oldest. `droppedFrames` increments when a push discards queued audio.
- Default consumer is a **discard drain** so an enabled mic without VRS-137 does not silently inflate drops.
- `setConsumerPaused(true)` stops draining; queue fills then drops — asserted by test.
- `setConsumer(handler)` reserved for VRS-137; not wired here.

**IPC:**

- Event `audio:push-frame` (not invoke) — streaming; validate even-length Int16, max 1 s, main-window sender only.
- Invoke `audio:get-stats` → `{ queueLength, capacity, droppedFrames, consumerPaused }`.
- Invoke `audio:set-consumer-paused`.

**Rejected:** unbounded queue; CLI subprocess; capture in output windows; build-time-only enablement.

### Edge cases

- Permission denied / no input devices: human-readable error; capture stays off; meter idle.
- Selected device unplugged (`devicechange`): fall back to default and refresh the list.
- Capture disabled: stop tracks, close AudioContext, drop worklet, no IPC frames.
- Processing toggle while running: restart the stream with new constraints.
- Malformed / oversized IPC frames: reject, do not enqueue.
- Consumer absent vs paused: absent/unpaused discards (drain); paused holds and drops-oldest.
- `getUserMedia` with `echoCancellation: false` on some OS drivers: still start; surface errors if the constraint fails.

### Test plan

- Unit `dropOldestPcmQueue.test.ts`: overflow drops oldest; `size <= capacity`; `droppedFrames` increases.
- Unit `audioPcm.test.ts`: 48 kHz → 16 kHz length; PCM16 clip; empty RMS 0.
- Unit `audioCaptureGateway.test.ts`: paused consumer + sustained push → drops and bounded length; unpaused drain keeps length 0.
- Unit IPC: `audio:get-stats` / `audio:set-consumer-paused` registered; invalid frame ignored.
- Component `LevelMeter` + `AudioSection`: enable toggle, processing toggle, meter `aria-valuenow`, denied-permission copy.
- `settingsSearch`: live-audio keywords resolve to the new section.

### Too large?

No. VAD, transcription, recording, transcript panel, and diagnostics UI stay out. Recording hook in design-doc §20 is VRS-141.

**Verdict:** Proceed with implementation.

## Implementation Review

### Iteration N−1 (pre-final) — 2026-08-18 — CHANGES_REQUIRED

Independent [Bugbot](88c88709-2151-4244-973a-ea89c4faa1c8) (no bugs after reconnect), [Security Review](ca72c27e-3c67-4fd7-9f32-9cabcb3cc13f) (no medium+), and [seven-dimension review](43fe283e-2f2c-4765-9194-1825211cfc57).

| Reviewer         | Result                                                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Bugbot           | No bugs.                                                                                                                              |
| Security         | No medium+. Operator-only IPC; fail-closed media permissions; validated PCM frames; bounded queue.                                    |
| Seven dimensions | Overall **CHANGES_REQUIRED**. UX: meter still said “Waiting…” after denial with enable on. Edge cases: any Overconstrained fell back. |

Earlier loop work (same ticket branch, before this iteration) already covered: fail-closed permissions, start-generation races, devicechange during in-flight `getUserMedia`, NotFound fallback, cancelled `listDevices`, saved-device SelectItem, and quality gates through 664 tests.

Fixes this iteration:

1. `LevelMeter` `failed` prop — enable on + error + not capturing shows “Microphone is not capturing…”, not Waiting.
2. Overconstrained fallback only for `deviceId` / unnamed constraint / NotFound; named processing constraints (`echoCancellation` etc.) do not fall back and get processing-specific copy.

### Iteration final — 2026-08-18 — PASS

Independent [Bugbot](88c88709-2151-4244-973a-ea89c4faa1c8) (no bugs), [Security Review](ca72c27e-3c67-4fd7-9f32-9cabcb3cc13f) (no medium+), and [seven-dimension re-review](39d4b85f-8de7-4d99-973a-ea89c4faa1c8).

| Dimension    | Verdict |
| ------------ | ------- |
| UX           | PASS    |
| Correctness  | PASS    |
| Edge cases   | PASS    |
| Performance  | PASS    |
| Testing      | PASS    |
| Architecture | PASS    |
| Consistency  | PASS    |

**Overall: PASS**

Quality gates: `npm run typecheck` 0 errors; `npm run lint` 0 warnings; `npm test` **111 suites / 668 tests** passed.

## Completion Summary

Shipped live microphone capture for Epic 28 without VAD, transcription, or recording.

**Shared:** 16 kHz PCM helpers, drop-oldest PCM16 queue (2 s / 32 000 samples), `AppSettings` fields `audioCaptureEnabled` (default false), `audioInputDeviceId`, `audioProcessingEnabled`, and `SYSTEM_DEFAULT_AUDIO_DEVICE_ID`.

**Main:** `AudioCaptureGateway` with discard drain when unpaused; pause fills then drop-oldest with `droppedFrames`; `audio:push-frame` / `get-stats` / `set-consumer-paused` gated to the operator window; media permission handler fail-closed (operator mic only; camera and output windows denied).

**Renderer:** AudioWorklet RMS + native-rate Float32 → downsample/PCM16 → IPC; `useLiveAudioCapture` on operator `App.tsx` only; Settings Hub Live Audio section with enable, device picker (saved-device placeholder when enumerate is empty), level meter, and processing toggle.

**Issues resolved during review:** start races vs `devicechange` / in-flight permission prompts; NotFound and deviceId-Overconstrained fallback without treating processing Overconstrained as a missing device; meter copy that claimed “Waiting…” after hard failure while enable stayed on; cancelled enumerate after start; permission denied UX and unauthorized IPC.

VRS-136 owns VAD; VRS-137 owns `TranscriptionEngine` / Moonshine; VRS-141 owns recording; VRS-148 owns diagnostics UI for drop counters.
