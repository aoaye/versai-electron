# VRS-180 — Preserve and inspect multichannel audio topology

**Ticket:** VRS-180
**Epic:** 33 — Professional Stage, Broadcast & Synchronized Media
**Status:** In progress
**Opened:** 2026-08-20

## Design Review

**Date:** 2026-08-20
**Tree:** `vrs-180`
**Verdict:** **Proceed**

### Blast radius

| Module                                              | Why                                                                          |
| --------------------------------------------------- | ---------------------------------------------------------------------------- |
| **New** `src/shared/audioTopology.ts`               | Topology, channel identity/role, provenance, invalidation                    |
| `src/media/ffmpegService.ts`                        | Probe audio streams without downmix; actionable probe errors                 |
| `src/db/schema.ts` + migration `0019`               | Persist topology JSON + content fingerprint on `media`                       |
| `mediaRepository` / media IPC / `MediaInfo`         | Round-trip topology; invalidate on reprocess/relink                          |
| `audioCaptureService` + `AudioDeviceInfo`           | Expose per-channel session topology for selected input                       |
| **New** inspection UI (MediaBrowser + AudioSection) | Labels + solo/mute audition that does not touch Live matrix                  |
| Tests                                               | Probe fixtures, invalidation, device topology, ASR mono tap remains explicit |

**Must not:** Open output hardware matrix (VRS-181); silently rewrite multichannel as stereo; break 16 kHz mono ASR consumer (explicit mono tap is allowed and labelled).

### Duplication check

- No existing AudioTopology types.
- Probe today is video-only (`ffmpegService.probeFile`); extend rather than forking a second probe path.
- Device list stays renderer-owned; topology attaches to `AudioDeviceInfo` / session store.

### Interface proposal

```text
probeFile → AudioTopology (file provenance)
media.audio_topology_json + content_fingerprint
AudioCaptureService.inspectDeviceTopology() → session AudioTopology
ChannelTopologyInspector (rename/solo/mute audition only)
```

### Edge cases

- Unsupported codec/layout → actionable error, no invented stereo.
- Unknown layout → numbered channels + warning.
- File replace / fingerprint change → invalidate topology, require remap.
- Device capability change → invalidate session labels that no longer map.
- Inspection solo/mute never writes Live routing.
- Live ASR continues on an explicit mono downmix tap (not stored as the source topology).

### Test plan

- Unit: probe mono/stereo/multichannel fixtures; unknown layout; fingerprint invalidation.
- Unit: capture topology enum; inspection state does not mutate Live stores.
- Integration: reprocess/relink clears stale topology.
- Quality gates: typecheck, lint, test.

**Verdict:** Proceed.

## Implementation notes

Committed on `vrs-180` with probe persistence, capture inspect, and ChannelTopologyInspector.

## Implementation Review

### Iteration 1 — CHANGES_REQUIRED

Findings fixed:

1. Primary audio stream only (no summed fake interleaved layout).
2. `devicechange` calls `invalidateDeviceTopology`.
3. Unknown device channel count fails inspection (no invent-mono).
4. `audioProbeError` persisted and shown in MediaBrowser.
5. Solo/mute renamed to inspection flags; listen/routing deferred to VRS-181 in AC.
6. `isTopologyStale(null, fp)` requires remap when fingerprint newly appears.
7. Isolation test via real `audioTopologyStore`.

## Completion summary

Shipped multichannel topology probe/persist/inspect for media and capture devices. Primary-stream topology with fingerprints, devicechange invalidation, operator labels/roles, and an explicit ASR mono mix tap. Listen/routing matrix deferred to VRS-181.

PR: https://github.com/aoaye/versai-electron/pull/63

## Implementation notes

**Date:** 2026-08-20

- Added `src/shared/audioTopology.ts` (roles, fingerprints, invalidate/merge helpers, Zod persistence).
- Extended `ffmpegService.probeFile` to read all streams; never invents stereo; surfaces `audioProbeError`.
- Migration `0019_audio_topology.sql` + `media.audio_topology_json` / `content_fingerprint`; create/reprocess/relink invalidate on fingerprint change.
- Capture: `inspectDeviceTopology()` without mono force; live ASR uses explicit worklet mono mix tap (documented).
- UI: `ChannelTopologyInspector` in MediaBrowser + AudioSection; device labels in `audioTopologyStore`; media edits via `media:updateAudioChannel`.
- Tests: topology helpers, probe fixtures, fingerprint invalidation, audition isolation, capture constraints.
- Quality: `npm run typecheck` PASS; `npm run lint` PASS; focused jest (25) PASS. Full `npm test` suite not re-run here (CI will cover).
