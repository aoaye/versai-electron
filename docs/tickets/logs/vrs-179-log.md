# VRS-179 — Implement native NDI output profiles on passing platforms

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed with soft-unblock of VRS-187 and **linux/x64-only** shipping scope (Windows/macOS remain DEFER per VRS-178).

### Blast radius

| Area          | Touch                                                                                 |
| ------------- | ------------------------------------------------------------------------------------- |
| Shared        | `src/shared/ndi/*` types, normalize, capability key, bounded frame queue              |
| Main          | `src/main/ndi/*` host + output service; IPC `ndi:*`; quit cleanup                     |
| Native        | `native/ndi-sender/` long-running Base SDK sender (stdin frames)                      |
| Preload / API | `ndi` surface on VersaiAPI                                                            |
| Settings / UI | Outputs section + Output Manager + WorkspaceFooter status; capture never labelled NDI |
| Packaging     | Linux `extraResources` for runtime + NOTICE; builder excludes spike tree              |
| Tests         | normalize, capability, frame queue, status honesty helpers                            |

### Duplication check

VRS-178 harness stays throwaway under `scripts/ndi-benchmark/`. Production sender is a separate stdin-driven binary; no import of spike into `src/`. Frame/audio queues reuse drop-oldest semantics already proven for PCM (`DropOldestPcmQueue` pattern), not a second compositor path — capture is `webContents.capturePage` of the existing Stream window (same React compositor as Stream/Audience templates).

### Interface proposal

- Capability: `integration.ndi` (`NDI_INTEGRATION_CAPABILITY`); soft `isNdiStartAllowed(hasCapability)` until VRS-187.
- Settings: `AppSettings.ndi` (`NdiOutputSettings`) — enabled, sourceName, width/height/fps, transparent, colorRange, audioSource, startOnEnable.
- Runtime: `NdiRuntimeStatus` phases `unavailable|disabled|starting|live|degraded|reconnecting|failed`.
- IPC: `ndi:getStatus`, `ndi:applySettings`, `ndi:start`, `ndi:stop`, `ndi:changed` event.
- Main/utility boundary: child process `versai_ndi_sender` (not renderer); bounded newest-preferring video queue (cap 2) + PCM tap via VAD `subscribePcm` or silence clock.

### Edge cases / failure modes

- Missing SDK/binary → `unavailable`, never Live.
- Unsupported OS/arch → `unavailable`.
- Capability false → refuse start; persist settings; Stream capture unchanged.
- Stream window closed while NDI on → degraded/reconnect; reopen stream when possible.
- Slow receiver / full pipe → drop oldest frames; Live path never blocks.
- Process crash → reconnecting then failed after budget; deterministic destroy on quit/profile stop.
- Entitlement loss later → settings readable; start gated.

### Soft-unblock VRS-187

Same pattern as Stage multiProfile: product path passes `hasCapability: true` until catalogue/`requireCapability` land. Domain key is stable now.

### Scope narrowing (from VRS-178)

AC “Windows, macOS, and Linux” → **linux/x64 only** for this ticket. Win/mac stay DEFER until harness PASS on those runners; UI must not claim NDI Live there.

### Test plan

- Unit: normalize defaults/clamps; capability gate; frame queue drop-oldest keep-newest; status never reports live without accepted-send counter.
- Manual / packaged (linux): discoverable named HB SDR source; transparent BGRA; stop/restart/quit cleanup; capture window label unchanged.

---

## Implementation Review — iteration 1

**Verdict:** CHANGES_REQUIRED

Findings (Bugbot + security + general):

- Cumulative `framesDropped` double-count
- Restart on every source-name keystroke
- Stream window opened without Live payload resync
- Missing operator-only IPC gate
- PCM used 16 kHz instead of 48 kHz
- stdin writes ignored backpressure
- `colorRange` unused; packaging could ship empty runtime

## Implementation Review — iteration 2

**Verdict:** PASS (all dimensions)

Fixes: delta drop accounting; blur-commit name + material-only restart; `ndi:stream-window-ready` resync; `isOperatorWebContents` on NDI IPC; `NDI_AUDIO_SAMPLE_RATE` + resample; stdin backpressure drops; full colour range coerce; `build:linux` runs `ndi:package-runtime`; unit tests extended.

Gates: `npm run typecheck`, `npm run lint`, `npm test` (1640 passed).

## Completion summary

VRS-179 ships linux/x64 NDI High Bandwidth SDR send as a transport beside Stream capture. Shared `integration.ndi` soft gate (until VRS-187); settings + Output Manager + footer honest status; main-process capture of the Stream compositor into a bounded newest-preferring queue; child-process `versai_ndi_sender` with Base SDK; 48 kHz float PCM (silence clock or program via VAD tap); packaging/NOTICE for linux; capture window never labelled NDI. Windows/macOS remain unavailable pending VRS-178 PASS.

Divergences from original ticket AC: platform scope narrowed to linux/x64 (VRS-178); colour range locked to full for HB SDR BGRA; soft-unblock of VRS-187.

---
