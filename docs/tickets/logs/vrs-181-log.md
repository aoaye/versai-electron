# VRS-181 — Route media channels through one multichannel output interface

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed with soft-unblock of VRS-187 (`audio.routing.multichannel`).

### Blast radius

| Area     | Touch                                                                                      |
| -------- | ------------------------------------------------------------------------------------------ |
| Shared   | `src/shared/audioRouting/*` — profile, matrix, presets, capability, normalize              |
| Renderer | `audioRoutingEngine` (Web Audio one-device sink), store/status, AudioSection matrix UI     |
| Settings | `AppSettings.audioRouting` + settingsStore hydrate                                         |
| Media    | Optional attach of Live/Preview `<audio>`/`<video>` to MAIN buses when routing active      |
| Tests    | normalize, capability, matrix invariants (click≠Main unless mapped), device-identity remap |

### Duplication check

VRS-180 topology is input/file inspection only — consume labels/roles; do not fork a second topology model. No existing output matrix. Soft-capability pattern matches NDI/Stage.

### Interface proposal

- Capability: `AUDIO_ROUTING_MULTICHANNEL_CAPABILITY = 'audio.routing.multichannel'`
- `AudioRoutingProfile` + `AudioRoutingLibrary` (one active device; routes: sourceBus → HW channel + gain/mute)
- Source buses: `MAIN_L|MAIN_R|CLICK|CUE|GUIDE|STEM_1..4`
- Engine: single `AudioContext` + `setSinkId`; ChannelMerger to HW; no multi-device / no OS-default fallback on loss
- Test tone: explicit hold, global warning, timeout, cancel on loss/navigation
- Soft product `hasCapability = true` until VRS-187

### Edge cases

- Missing/changed device → remapNeeded, silence, operator alert; slides still work
- Capability false → refuse activation; keep saved profiles
- Multi-device select → explanatory UI only
- createMediaElementSource once-per-element
- Sample-rate mismatch → bounded resample via AudioContext rate; show negotiated SR/buffer/latency

### Test plan

Unit: normalize/presets/capability; click→Main forbidden unless mapped; remapNeeded fingerprint; engine matrix apply (pure helpers). Gates: typecheck/lint/test.

### Soft-unblock VRS-187

Stable key + activation gate; catalogue/`requireCapability` remain VRS-187.

---

## Implementation Review — iteration 1

**Verdict:** CHANGES_REQUIRED

Findings fixed: attach follows engine `live` + generation; hydrate activate; setSinkId required; activation failure clears enabled; remapNeeded preserved; device/profile changes sync engine; Audience mutes HTML program audio; media remount generation after teardown.

## Implementation Review — iteration 2

**Verdict:** PASS (gates: typecheck, lint, test)

## Completion summary

VRS-181 ships one-device multichannel output routing: shared `AudioRoutingLibrary` with soft `audio.routing.multichannel` gate; Web Audio engine with required `setSinkId`, matrix, meters, hold test tone, device-loss silence (no OS default fallback); Settings matrix UI; Live/Preview attach when engine live; Audience window mutes HTML program audio so the operator interface owns routed sound. Soft-unblocked VRS-187.

Divergences: Chromium `setSinkId` required (unavailable → honest status); Audience does not run a second engine — mutes instead; HW channel count is operator-confirmed.

---
