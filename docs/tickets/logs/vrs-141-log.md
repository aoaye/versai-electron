# VRS-141 — Add optional local service recording

**Ticket:** VRS-141
**Epic:** 28 — Live Audio & Transcription
**Status:** In progress
**Opened:** 2026-08-20

## Design Review

**Date:** 2026-08-20
**Tree:** `vrs-141`
**Verdict:** **Proceed** (blockers VRS-161/174/180 now Complete)

### Blast radius

| Module                           | Why                                                       |
| -------------------------------- | --------------------------------------------------------- |
| Settings                         | `recordingEnabledDefault`, retention days/GB, wipe        |
| **New** recording service (main) | WAV/FLAC writer, multichannel PCM, retention job          |
| Sidecar / DB row                 | serviceRunId, topology, sample count, clock mapping refs  |
| Renderer                         | Preflight disclosure, start/stop, persistent indicator    |
| Capture path                     | Tee multichannel frames to recorder; ASR remains mono tap |
| VRS-161                          | `ensureServiceRunForFallback('RECORDING')` on start       |
| VRS-174                          | Append AUDIO_SAMPLES mapping segment for recording        |
| VRS-180                          | Persist device topology into recording metadata           |

### Decisions

- Default off; local userData only; one device; lossless WAV for v1 simplicity unless FLAC already available.
- Consent/policy text logged as open question for user/legal.
- No silent downmix of recorded channels.

**Verdict:** Proceed.

## Open consent / policy question (user / legal sign-off)

**Date:** 2026-08-20

Technical controls in this ticket do **not** constitute congregational consent or a retention
policy. Before shipping recording to operators, confirm with product/legal:

1. What disclosure text must appear in the preflight dialog (and any first-run notice)?
2. Is a local “record by default” preference allowed for unmanaged installs, or only under an
   organization policy?
3. Who may wipe recordings, and must wipe be logged?
4. Retention defaults (days / max GB) and whether they may be raised without admin approval.

Until sign-off, the UI uses plain technical language (“local archive”, “never uploaded
automatically”) and keeps recording **off** by default.

## Implementation notes

**Date:** 2026-08-20
**Tree:** `vrs-141`

### What shipped

- Main-process WAV writer (`pcm_s16le`, interleaved, channel-preserving) under
  `userData/recordings/` with JSON sidecars (serviceRunId, deviceId, AudioTopology, sampleRate,
  sampleCount, serviceTimeOriginUs, clock mapping segment ids, discontinuities).
- IPC `recording:start|stop|status|list|wipe|prune|addMappingSegment|recordDiscontinuity` +
  `recording:push-frame`.
- Worklet tee: mono mix remains ASR-only; when recording is enabled, interleaved Float32 is posted
  without downmix.
- Preflight dialog discloses local default and supports per-run override; persistent REC banner +
  header control while active.
- Settings: `recordingEnabledDefault` (false), retention days/GB, wipe-all.
- Start path awaits `ensureServiceRunForLive({ startSource: 'RECORDING' })` and appends
  `audioSampleAdapter` mapping via `serviceClock:appendMapping`.
- Retention prune by mtime age and/or max GB; unit-tested with temp dirs.
- V1 rejects multi-device aggregation (`assertSingleRecordingDevice`).

## Implementation review — iteration 1

**Date:** 2026-08-20
**Verdict:** **CHANGES_REQUIRED**

Findings addressed in iteration 2:

1. Active WAV/sidecar excluded from prune via `excludePaths`.
2. Capture `ended` track path calls `recording.recordDiscontinuity('input_track_ended')`.
3. `before-quit` best-effort `stopRecording()` so WAV headers finalize.
4. Start path aligns writer `channelCount` to live `captureChannelCount` (track + worklet).
5. Mismatched append frames soft-fail into discontinuities instead of throwing.
6. Boot hydrates recording status; tests cover exclude, discontinuity, finalize, soft-fail.
7. Soft-cap note: after `stop`, prune can delete the just-finished file if it alone exceeds
   `maxGb` (oldest-first; a sole oversized file is removed). Operators should set max GB above
   expected service length.

## Implementation review — iteration 2

**Date:** 2026-08-20
**Verdict:** **CHANGES_REQUIRED** (start-path orphan writer; hydrate/tee ordering)

Addressed in iteration 3:

1. Tee enabled only after main `recording.start` succeeds; catch rollbacks with `recording.stop()`.
2. `hydrateStatus` re-arms capture+tee or finalizes orphan writers after reload.
3. Track-end finalizes via `recording.stop` + `versai:recording-interrupted` UI hydrate.
4. Stop failure reconciles UI against main `recording:status`.
5. Int16 append soft-fails like Float32.

Security review: no medium+ findings ([Security Review](7797a5ae-d1e6-4566-931c-038bf2506fa9)).
Bugbot findings addressed as above ([Bugbot](3390cf6d-3d18-42c1-90ac-6a3c77c9e7d0)).

## Implementation review — iteration 3 (pending)

## Implementation review — iteration 3

**Date:** 2026-08-20
**Verdict:** **CHANGES_REQUIRED** (stop/teardown while tee on; failed-stop tee mismatch)

Addressed in iteration 4:

1. `audioCaptureService.stop()` finalizes via `finalizeRecordingSessionIfActive`.
2. Capture restart records `capture_restart` discontinuity without killing the writer.
3. Failed `stopRecording` re-aligns tee with main `stillActive`.
4. Int16 soft-fail unit test added.

## Implementation review — iteration 4 (pending)

## Implementation review — iteration 4

**Date:** 2026-08-20
**Verdict:** **CHANGES_REQUIRED** (capture unit mocks lacked channelCount)

Addressed:

1. `audioCaptureService` test mocks include `getSettings`/`getCapabilities` channelCount.
2. Unit tests for stop-finalize and `capture_restart` discontinuity.

## Completion summary

**Date:** 2026-08-20

Shipped optional local multichannel service recording (WAV + sidecar under `userData/recordings`),
IPC, worklet tee, preflight/REC UI, retention, and clock-mapping anchors. Follow-up hardening
covered active-file prune exclusion, quit finalize, live channel alignment, start rollback,
hydrate re-arm, and capture-stop finalize. Consent/policy text remains an open product/legal
sign-off (technical default remains off).

## Implementation review — final

**Date:** 2026-08-20
**Verdict:** **PASS** ([review](37dd1eec-4a3e-4afe-afd2-543b85a25535))
**PR:** https://github.com/aoaye/versai-electron/pull/65 (merged)
**Security:** no medium+ findings ([Security Review](7797a5ae-d1e6-4566-931c-038bf2506fa9))
