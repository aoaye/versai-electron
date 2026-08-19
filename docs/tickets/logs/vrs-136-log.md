# VRS-136 — Add voice activity detection

**Ticket:** VRS-136
**Epic:** 28 — Live Audio & Transcription
**Status:** In review
**Opened:** 2026-08-19

## Design Review

**Date:** 2026-08-19
**Tree:** `vrs-136` from `origin/main` at `cb2a129` (VRS-135 merged)
**Verdict:** **Proceed as scoped.** One concern (speech/non-speech timing on the live PCM path). Do not split. Do not pull VRS-137 decode, VRS-138 boundaries, VRS-142 search triggers, or VRS-148 panel UI.

### Blast radius

| Module                                                                       | Why                                                                              |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **New** `src/shared/audioVad.ts`                                             | Event types, config, sensitivity → threshold mapping, hop/hangover defaults      |
| **New** `src/shared/energyVad.ts`                                            | Production energy VAD (PCM16 hop RMS); spike-equivalent, not imported from spike |
| `src/shared/types.ts`                                                        | `AppSettings`: `audioVadEnabled`, `audioVadSensitivity`                          |
| `src/shared/ipc/versaiApi.ts`                                                | `getVadSnapshot` on `VersaiAudioApi`                                             |
| `src/shared/index.ts`                                                        | Re-exports                                                                       |
| `src/main/store.ts`                                                          | Defaults for VAD settings                                                        |
| **New** `src/main/audio/vadPipeline.ts`                                      | Post-queue VAD stage; hangover; event ring; PCM fan-out for VRS-137              |
| `src/main/audio/audioCaptureGateway.ts`                                      | Wire VAD as default consumer on drain (compose; pause/drop semantics unchanged)  |
| `src/main/ipc/handlers/audio.ts`                                             | `audio:get-vad-snapshot`; install pipeline on register                           |
| `src/main/ipc/handlers/settings.ts`                                          | Apply VAD config when settings update                                            |
| `src/preload/index.ts`                                                       | Bridge snapshot                                                                  |
| `src/renderer/src/stores/settingsStore.ts`                                   | Persist VAD settings                                                             |
| `src/renderer/src/components/settings/sections/AudioSection.tsx`             | Toggle + sensitivity                                                             |
| `src/renderer/src/components/settings/settingsSearch.ts`                     | Search rows                                                                      |
| Tests under `tests/unit/shared`, `tests/unit/audio`, `tests/unit/components` | Fixtures + pipeline + IPC + UI                                                   |

**Must not touch:** `scripts/transcribe-spike/`; TranscriptionEngine; LiveDiagnosticsPanel; recording; output windows.

### Duplication check

- Spike `vadGate` / `vadGateHops` in `scripts/transcribe-spike/src/policies/vadGate.ts` — **reimplement** for PCM16 in `src/shared`; do not import the spike.
- Worklet RMS stays metering-only; VAD runs on main after the queue.
- No second settings surface — extend Live Audio section.

### Interface proposal

Placement:

```text
Renderer → audio:push-frame → AudioCaptureGateway (drop-oldest)
  → VadPipeline.process(pcm16) → speechStart / speechEnd + PCM passthrough
  → future TranscriptionEngine (VRS-137)
```

- Pluggable `VoiceActivityDetector` with **energy** as v1 backend (WebRTC native packaging deferred; energy meets ACs).
- Settings: `audioVadEnabled` default `true`, `audioVadSensitivity` default `0.35` (conservative).
- Diagnostics hook (not VRS-148 UI): bounded event ring + `audio:get-vad-snapshot` (operator-gated).

**Rejected:** cloud VAD; VAD as scripture-search trigger; VAD deciding sentence boundaries; importing spike; VRS-148 panel.

### Edge cases

- Silence-only fixture: no `speechStart`.
- Short blips: suppressed by `minSpeechMs`.
- Capture paused / no PCM: no new events; reset on pipeline reset.
- Drop-oldest: VAD only sees post-drop audio.
- Sensitivity change: live `configure()`, no capture restart.
- Stop mid-speech: emit final `speechEnd` on reset.

### Test plan

- Unit energy VAD: speech → start/end; silence → no starts; hangover; sensitivity.
- Unit `vadPipeline`: timestamps; disable → no events; snapshot ring bounded.
- Gateway pause/drops unchanged with VAD attached.
- IPC snapshot + unauthorized rejection.
- AudioSection + settingsSearch for VAD controls.

### Too large?

No. Clarify AC “visible in diagnostics (VRS-148)” as **snapshot hook only**; panel stays VRS-148.

**Verdict:** Proceed with implementation.

## Implementation Review

### Iteration 1 — 2026-08-19 — CHANGES_REQUIRED

Independent [Bugbot](32055c0d-3319-4645-ac42-bda78f521a36), [Security Review](0e1ac9f0-6d2a-425b-b2e7-655038878dbb), and [seven-dimension review](35ab22a0-ac5c-4800-9c03-5c5f27fabba3).

| Reviewer         | Result                                                                                                   |
| ---------------- | -------------------------------------------------------------------------------------------------------- |
| Security         | No medium+. Operator-gated snapshot; bounded timing metadata.                                            |
| Bugbot           | High: VAD clock never reset on capture stop/restart. Medium: disabling VAD left stale `inSpeech`.        |
| Seven dimensions | **CHANGES_REQUIRED** (Correctness / Edge cases / Testing): session reset only on the capture-cycle path. |

Fixes: `VadPipeline.resetSession` + `audio:reset-vad-session`; disable VAD mid-speech emits `speechEnd` and clears hangover.

### Iteration 2 — 2026-08-19 — CHANGES_REQUIRED

Independent [Bugbot](9caa5cd2-a5be-4699-855f-3eefed6d7f27) and [seven-dimension review](35ab22a0-ac5c-4800-9c03-5c5f27fabba3).

| Reviewer         | Result                                                              |
| ---------------- | ------------------------------------------------------------------- |
| Bugbot           | Medium: abnormal stop (track ended / unplug) still skipped reset.   |
| Seven dimensions | **CHANGES_REQUIRED**: same gap plus missing tests for reset wiring. |

Fix: `AudioCaptureService.teardown()` always calls `resetVadSession` (covers `stop`, `start` teardown, `handleTrackEnded`, unmount). Tests: track-ended reset; IPC operator reset zeros snapshot.

### Iteration 3 — 2026-08-19 — PASS

Independent [Bugbot](8c72145a-9fd3-41e1-a4f0-0962f05e371c) (no bugs), [Security Review](f062ad6a-a585-4186-97fc-4ef2f05f19d1) (no medium+), and [seven-dimension re-review](376c795c-3f02-49c3-9f4b-c8b9aa8bfa0e).

Seven VAD dimensions **PASS**. Consistency CHANGES_REQUIRED was against a stale local `main` (unrelated deletions). Rebased onto `origin/main` (`7f6e5d8`, VRS-127); the PR diff is VRS-136-only.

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

Quality gates: `npm run typecheck` 0 errors; `npm run lint` 0 warnings; `npm test` **125 suites / 764 tests** after rebase onto `origin/main` (VRS-127).

## Completion Summary

Shipped local energy VAD on the main-process PCM path **after** the VRS-135 drop-oldest queue. Emits `speechStart` / `speechEnd` as timing evidence only (no decode policy, no scripture search).

**Shared:** `EnergyVad` hop RMS + hangover; `VadConfig` / `VadEvent` / snapshot types; sensitivity maps to RMS threshold without a rebuild.

**Main:** `VadPipeline` consumes gateway drain, bounded 64-event ring, PCM fan-out reserved for VRS-137. Settings `audioVadEnabled` / `audioVadSensitivity` apply live. Diagnostics hook `audio:get-vad-snapshot` (operator-gated). Capture teardown / `audio:reset-vad-session` resets the audio clock and closes open speech.

**Renderer:** Live Audio toggle + sensitivity slider; no VRS-148 panel.

**Issues resolved in review:** session clock not reset on stop/restart; stale `inSpeech` after disable; track-ended / unmount skip of session reset.

VRS-137 owns decode scheduling; VRS-148 owns diagnostics UI.
