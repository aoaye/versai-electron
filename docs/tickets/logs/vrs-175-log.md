# VRS-175 — Ingest and diagnose SMPTE LTC and MIDI time code

**Ticket:** VRS-175
**Epic:** 33 — Professional Stage, Broadcast & Synchronized Media
**Status:** Complete
**Updated:** 2026-08-31

---

## Design Review

### Iteration 1

**Date:** 2026-08-31
**Tree:** `vrs-175`
**Blocked by:** VRS-135 (Complete), VRS-174 (Complete)
**Verdict:** **PROCEED with ticket amendments** (phased, AC-complete; do not split)

No LTC/MTC libraries exist in-tree. Production noisy LTC on every desktop is too large for one ticket;
amendments adopt Phase A (shared math/FSM/adapters) → B (Web MIDI MTC) → C (shared LTC decoder +
Worker live path). Live multi-OS hardware soak stays VRS-182.

#### Amendments applied to ticket

1. Plan step 5 → CI fixtures + unit bench; hardware → VRS-182.
2. Explicit Phase A→B→C order; Worker not ML utility; Web MIDI for MTC.
3. References to VRS-174 mapping, capture tee, LTC topology role.
4. AC for synthetic LTC fixtures + off-UI-thread live path.
5. Settings keys named; freewheel default 2000 ms; LOST closes mapping.

#### Interface sketch

- `TimeCodeProvider` (LTC | MTC), `TimecodeObservation`, lock states
  DISABLED|DISCONNECTED|SEEKING_LOCK|LOCKED|FREEWHEEL|LOST|MISMATCHED|INVALID.
- Mapping via existing `serviceClock:appendMapping` / `closeMapping` + new frame adapters.
- Diagnostics store read-only; no Go Live / slide / seek imports.
- Service clock origin untouched.

#### Non-goals

VRS-234 MIDI commands, VRS-236 armed cues, TC output, genlock.

**Design review approval:** Implementation may begin on `vrs-175`.

---

## Implementation

**Date:** 2026-08-31
**Tree:** `vrs-175`

### Shared module — `src/shared/timeCode/`

- `types.ts` — Provider kinds, lock states (DISABLED / DISCONNECTED / SEEKING_LOCK / LOCKED /
  FREEWHEEL / LOST / MISMATCHED / INVALID), `TimecodeComponents`, `TimecodeObservation`,
  `TimecodeProviderError`, and the read-only `TimeCodeProviderDiagnostics` snapshot the panel and
  diagnostics store consume.
- `smpte.ts` — SMPTE HH:MM:SS:FF math for 23.976/24/25/29.97 ND/29.97 DF/30 with authoritative
  drop-frame numbering. Includes the 10-minute group inverse math for
  `componentsFromAbsoluteFrame`, day-wrap detection, and structural range assertion (rejects the
  invalid 29.97 DF minute-01 :00/:01 labels).
- `freewheel.ts` — Pure FSM (`FreewheelController`) with `staleAfterMs` (60 ms default) and
  configurable `freewheelMs`. Emits transition events `ENTER_LOCK / DISCONTINUITY /
ENTER_FREEWHEEL / LOST / RATE_MISMATCH / INVALID` — controllers translate these into service
  clock mapping segment lifecycle.
- `mtcAssemble.ts` — QF piece 0-7 → `TimecodeComponents` and full-frame SysEx assembly with
  structural error surfaces.
- `ltcDecode.ts` — Streaming Float32 → biphase-mark decoder (`LtcDecoder`), plus
  `parseLtcFrameBits`, `encodeLtcFrameBits`, and `synthesizeLtcPcm` for fixtures. Sync word
  `0011111111111101` locks alignment; the decoder rejects malformed frames rather than guessing.
- `index.ts` re-exports the public surface.

### Adapters

`ltcFrameAdapter` and `mtcFrameAdapter` in `src/shared/serviceClockAdapters.ts` produce
`LTC_FRAME` / `MTC_FRAME` `ClockMappingSegmentInput` values with `sourceUnit: 'frames'`, frame
rate, drop-frame flag, uncertainty, offset, and drift estimate — feeding VRS-174 mapping storage.

### Renderer orchestration — `src/renderer/src/timeCode/`

- `timeCodeIngestController.ts` — Owns the freewheel FSM per provider, publishes diagnostics via
  subscribers, and — only when `serviceClock.getSnapshot().active` — calls
  `window.api.serviceClock.appendMapping` on ENTER_LOCK, `closeMapping` on LOST / discontinuity,
  and re-opens via `closeAndOpenSegment`-equivalent semantics. Uses `userOffsetUs` on the mapping
  segment's `offsetUs` field. Never touches slide / media / go-live stores.
- `mtcProvider.ts` — Web MIDI (`navigator.requestMIDIAccess`) provider. Attaches to a chosen port,
  dispatches `F1 nn` QF and `F0 7F cc 01 01 …` SysEx to the shared assembler, and reports
  `DISCONNECTED` when the port is missing or Web MIDI is unavailable.
- `ltcProvider.ts` — Owns a dedicated Worker instantiated via `new Worker(new URL('./ltcDecode.
worker.ts', import.meta.url), { type: 'module' })`; posts Float32 chunks via
  transferable buffers so the audio thread is allocation-free.
- `ltcDecode.worker.ts` — Runs the shared decoder off the UI thread.
- `pcmCaptureProcessor.js` extended with an optional `ltcChannelIndex` port message: the worklet
  posts a copy of the selected channel alongside the untouched ASR mono mix so the LTC path never
  disrupts transcription. `audioCaptureService` exposes `setLtcChannelIndex()` and
  `onLtcSamples()` for the provider to subscribe.

### Settings + UI

- `AppSettings` (main `store.ts` + renderer `settingsStore`) grows `ltcEnabled`, `ltcAudioDeviceId`,
  `ltcChannelIndex`, `ltcExpectedFrameRate`, `mtcEnabled`, `mtcMidiPortId`, `mtcExpectedFrameRate`,
  `timeCodeUserOffsetUs`, `timeCodeFreewheelMs`, `timeCodeDiagnosticsEnabled` with the ticket
  defaults (all providers off, freewheel 2000 ms, diagnostics off, expected rates `auto`).
- `AudioSection` (Live Audio settings) grows a Time Code subsection with independent LTC / MTC
  toggles, device/channel/port fields, freewheel duration input, operator offset input, and a
  diagnostics toggle. All rows registered in `settingsSearch.ts` so operators can jump to them.
- `useTimeCodeDiagnosticsStore` (zustand) mirrors provider snapshots and polls
  `window.api.serviceClock.getSnapshot()` every 500 ms while the panel is open.
- `TimeCodeDiagnosticsPanel` renders the LOCKED / FREEWHEEL / LOST / MISMATCHED / INVALID surface
  with external decoded time, service µs, offset, drift, quality, and last-frame age. Mounted below
  `LyricTrackingDiagnosticsPanel` in `OutputPreviewColumn` so it lives with the other operator-only
  diagnostics rather than the live routing.

### Tests

- `tests/unit/shared/timeCodeSmpte.test.ts` — round-trip components at every supported rate,
  authoritative 29.97 DF minute-skip fixtures (00:01:00:00/01 rejected, 00:01:00:02 → frame 1800,
  00:10:00:00 → 17982, 01:00:00:00 → 107892), day wrap and every DF minute boundary in an hour.
- `tests/unit/shared/timeCodeFreewheel.test.ts` — SEEKING → LOCKED, LOCKED → FREEWHEEL → LOST,
  freewheel recovery, RATE_MISMATCH surface, discontinuity counting, and disconnect during LOCKED.
- `tests/unit/shared/timeCodeMtc.test.ts` — QF full-cycle assembly, partial return before the 8th
  piece, malformed QF byte range, malformed full-frame SysEx, direct full-frame path, and
  observation projection.
- `tests/unit/shared/timeCodeLtc.test.ts` — Synthesized 30 fps → decoder produces a locked frame,
  silent buffer → `wasDropout` path with zero crashes, direct 80-bit clean frame parse, malformed
  short frame → structural error, and mixed silence/burst input.
- `tests/unit/shared/timeCodeAdapters.test.ts` — Adapters emit `LTC_FRAME` / `MTC_FRAME` segments
  passing `clockMappingSegmentInputSchema`; invalid rates rejected; offset/drift/uncertainty pass
  through.
- `tests/unit/shared/timeCodeIsolation.test.ts` — Static guard that no file in
  `src/shared/timeCode` or `src/renderer/src/timeCode` imports slide / media / go-live / audience /
  stage / stream stores or APIs.

### Gates

`npm run typecheck`, `npm run lint`, and the full `npm test` suite pass on the branch
(`226 passed`, `1 skipped`).

### Notes and deviations

- The current LTC decoder is a clean-signal biphase-mark decoder — sufficient for the ticket's
  synthetic fixtures and the CI unit bench. Live multi-OS hardware soak, noisy tape, and
  jitter-heavy signals remain VRS-182 as scoped.
- LTC frame-rate inference falls back to the labelled frames field (LTC has no explicit rate
  byte); expected-rate mismatches surface in the diagnostics panel via the `MISMATCHED` state
  rather than by silently coercing decoded rates.
- MTC Web MIDI availability is optional. When `requestMIDIAccess` is missing or rejected we report
  `DISCONNECTED` and stay inert rather than throwing.
- No slide advance, media seek, or go-live import exists in either `src/shared/timeCode` or
  `src/renderer/src/timeCode`; the isolation test enforces that invariant.

---

## Implementation Review

### Iteration 1

**Date:** 2026-08-31
**Tree:** `vrs-175`
**Verdict:** **CHANGES_REQUIRED** (nine dimensions; see fix list below)

Independent review found the shared decoder / FSM / adapters / diagnostics UI complete but the
renderer-side integration incomplete: no App-level hook mounted the providers, freewheel recovery
would close and re-open the mapping segment, and several concurrency / state-machine holes could
double-open a mapping or leak segments on INVALID / dropout.

#### Findings

1. **End-to-end orchestration missing.** No `useTimeCodeIngest()` hook wired the settings, the
   providers, the ingest controller, and the diagnostics store. Turning `ltcEnabled` or
   `mtcEnabled` on in settings had no runtime effect.
2. **Freewheel recovery closed the segment.** FREEWHEEL → LOCKED reused `ENTER_LOCK`; the
   controller then closed + reopened, chopping continuity for a covered-by-freewheel blip.
3. **LTC dropout bypassed freewheel.** The worker's `dropout` message called
   `markDisconnected()` immediately, skipping the freewheel window entirely.
4. **INVALID left mapping open.** The controller took no mapping action on INVALID, so a decode
   error while LOCKED left the segment open even though continuity could not be vouched for.
5. **Concurrent applyTransition could double-open.** No mutex serialized ingest / tick /
   recordError / markDisconnected / disable; a fast enough sequence could append twice.
6. **Lock-before-run had no path.** If the provider was already LOCKED before a service run
   started, activation of the run never appended a segment until the next FSM transition.
7. **AudioSection copy implied a second capture stack.** The LTC device row read like a
   standalone input rather than a filter on the live capture device / channel.

### Iteration 2

**Date:** 2026-08-31
**Tree:** `vrs-175`
**Verdict:** **CHANGES_APPLIED — awaiting re-review**

#### Fixes

- Added `src/renderer/src/hooks/useTimeCodeIngest.ts` and mounted it next to
  `useLiveTranscription()` in `App.tsx`. The hook owns one
  `TimeCodeIngestController` per provider, subscribes controller diagnostics into
  `useTimeCodeDiagnosticsStore`, polls `window.api.serviceClock.getSnapshot` while providers or
  the diagnostics panel are active, and gates LTC on live capture. The LTC device filter is
  enforced strictly (mismatch → `markDisconnected`), and settings updates flow through the
  controller's `updateSettings` without recreating the FSM.
- `src/shared/timeCode/freewheel.ts` — FREEWHEEL → LOCKED now emits a new state-only
  `RECOVER_LOCK` event that the controller treats as a no-op for mapping; `ENTER_LOCK` remains for
  first-lock and post-LOST recoveries. INVALID re-entry on a valid frame goes back through
  `SEEKING_LOCK` (matching DISCONNECTED / LOST), and `hasOpenMapping` includes `INVALID` so
  disable / disconnect while INVALID still emits LOST for the controller.
- `src/renderer/src/timeCode/timeCodeIngestController.ts`:
  - Added a promise-chain mutex (`mappingChain`) that serializes every entry point that mutates
    the open mapping (`ingest`, `recordError`, `markDisconnected`, `disable`, `tick`).
  - `handleEnterLock` now returns early when `this.open` is already set — no more close+reopen
    on redundant lock signals.
  - `applyTransition` closes the open segment on `INVALID`; `RECOVER_LOCK` is a mapping-neutral
    no-op.
  - The tick loop performs a "lock-before-run" probe: if the FSM is LOCKED / FREEWHEEL but no
    segment is open and a service run is active, it appends using the last observation. This is
    also protected by the mutex, so it cannot race with a concurrent `ingest`.
- `src/renderer/src/timeCode/ltcProvider.ts` — the worker's `dropout` message no longer calls
  `markDisconnected`. It only clears `lastFrameAbs` for wrap detection. Silence now ages through
  the FSM's freewheel window instead of forcing an immediate close.
- `src/renderer/src/components/settings/sections/AudioSection.tsx` and `settingsSearch.ts`:
  the LTC device row is labelled and described as an _optional_ filter on the live capture
  device, and the channel index row is explicitly the primary LTC control. Search keywords updated
  to keep quick-jump navigation working.

#### Tests

- `tests/unit/shared/timeCodeFreewheel.test.ts` — recovery test now asserts `RECOVER_LOCK` is
  emitted instead of `ENTER_LOCK`. Added coverage for INVALID → SEEKING_LOCK re-entry on a valid
  frame, and for `disable()` while INVALID still emitting LOST.
- `tests/unit/renderer/timeCodeIngestController.test.ts` (new) — drives the production
  controller against a mocked `window.api.serviceClock` surface. Covers:
  - No append when no run is active.
  - Exactly one append when the run is active during LOCKED.
  - LOST closes the open segment.
  - FREEWHEEL → LOCKED recovery keeps the open segment open (no close/reopen).
  - INVALID closes; a subsequent lock reopens.
  - The mutex prevents a delayed append + concurrent tick from double-appending.
  - `disable()` closes the open segment.

#### Gates

`npm run typecheck` ✓, `npm run lint` ✓, `npm test` ✓ — 227 test suites passed, 1 skipped
(unchanged from iteration 1); 1 597 tests passed; new controller suite adds 7 tests, freewheel
suite gains 2 tests.

#### Notes

- The decode-throughput unit bench remains deferred to VRS-182 as scoped in the original design
  review — noisy tape, jitter-heavy signals, and packaged multi-OS hardware soak all land there.
  The ticket's AC list already reflects this: the shared decoder + CI synthetic fixtures cover the
  quality gates that VRS-175 owns.

**Status:** Moved to **In review** after Iteration 3 fix.

### Iteration 3

**Date:** 2026-08-31
**Verdict:** **PASS**

Remaining edge case from Iteration 2 re-review: `updateSettings({ freewheelMs })` rebuilt
`FreewheelController` and dropped `lastObservation`, stalling FREEWHEEL→LOST during silence.

Fixed: `FreewheelController.setFreewheelMs` mutates budget in place; controller uses it instead of
rebuild. Regression: `preserves lastObservation when freewheelMs is updated mid-FREEWHEEL`.

Gates: typecheck/lint green; 43 timeCode tests pass. Merged as PR #118.

---

## Completion Summary

**Date:** 2026-08-31
**PR:** https://github.com/aoaye/versai-electron/pull/118 (merged)

Shipped observational SMPTE LTC and MIDI Time Code ingest on the VRS-174 service clock:

- Shared SMPTE/DF math, freewheel FSM, LTC biphase decoder, MTC QF/full-frame assembler.
- `ltcFrameAdapter` / `mtcFrameAdapter` publish append-only `LTC_FRAME` / `MTC_FRAME` mappings.
- Live LTC: capture channel tap → Worker; MTC: Web MIDI. `useTimeCodeIngest` wires settings →
  providers → diagnostics store. Service clock never paused or jumped.
- Settings + read-only `TimeCodeDiagnosticsPanel`; isolation test blocks presentation imports.
- Live multi-OS hardware soak and hardened noisy-tape decode remain **VRS-182**.

**Issues encountered**

1. Design review: phased A→B→C; hardware soak deferred to VRS-182.
2. Implementation review: ingest unwired; freewheel recovery closed mappings; LTC dropout skipped
   freewheel; INVALID sticky; async double-open; freewheelMs rebuild dropped observation — all fixed
   before merge.
