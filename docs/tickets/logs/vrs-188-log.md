# VRS-188 — Freeze live-run capabilities and preserve downgrade compatibility

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — bind immutable run snapshot at `startRun`; sticky-allow live gates; current decisions for admin/next-run; deferred non-modal notice.

### Blast radius

| Area     | Touch                                                                                                          |
| -------- | -------------------------------------------------------------------------------------------------------------- |
| Shared   | `ServiceRunCapabilitySnapshot` types; optional preflight stub for VRS-182                                      |
| DB       | `service_runs.capability_snapshot_json` migration                                                              |
| Main     | Capture/release on start/end/discard/interrupt; `capabilityGate` live vs current; NDI sync uses live effective |
| Renderer | Deferred entitlement change banner; audio activate uses live helper when available                             |
| Tests    | Mid-run expiry/revoke/fixture swap; restart clears freeze; downgrade fixtures                                  |

### Duplication check

Reuse public entitlement decisions at capture time — do not invent parallel `service_run` grant rows. VRS-182 owns preflight UI; this ticket only records `preflight.completed` (false on fallback).

### Interface proposal

- `captureRunCapabilitySnapshot(runId, startSource)` → immutable blob + in-memory ACTIVE freeze
- `getActiveRunCapabilitySnapshot()` / `releaseRunCapabilitySnapshot()`
- `isCapabilityAllowedForLiveSession` / `requireCapabilityForLiveSession` (sticky ALLOWED from snap ∥ current)
- `requireCapabilityNow` unchanged for settings / new premium admin
- Deferred delta on entitlements:changed while ACTIVE

### Edge cases

Process restart → INTERRUPTED, no in-memory freeze. Null snap after end → current only. Remote/server auth never frozen. Core Free always allowed. Downgrade retains premium settings data.

### Test plan

Unit: bind/release, sticky NDI mid-run, stage/audio, fallback preflight false, restart, downgrade normalize under Core.

---

## Implementation Review — Iteration 1

**Date:** 2026-09-01  
**Verdict:** CHANGES_REQUIRED

Bugbot: NDI sticky flag survived End Service (no `setCapability` after freeze release).  
generalPurpose: `serviceEventsHandlers` broke on freeze bind; virtual-clock AC overclaimed; missing NDI re-sync regression test.

---

## Implementation Review — Iteration 2

**Date:** 2026-09-01  
**Fixes:** `syncNdiAfterFreezeRelease` on end/discard; entitlement mocks + freeze release in IPC tests; AC wording matched mid-run decision-swap coverage.

**Overall: PASS** (security: no medium+; bugbot high fixed; generalPurpose PASS)

---

## Completion Summary

Shipped live-run capability freeze on top of VRS-161/186/187:

- Immutable `ServiceRunCapabilitySnapshot` bound at `serviceEvents:startRun`, persisted on `service_runs.capability_snapshot_json`, released on end/discard/startup interrupt.
- Sticky-allow live gates (`requireCapabilityForLiveSession`) for NDI, Stage multi-route, and audio activate; settings/admin stay on current decisions.
- Non-modal deferred entitlement notice during ACTIVE runs; NDI capability re-synced after freeze release so mid-run sticky does not outlive the service.
- Fallback starts record `preflight.completed: false` for VRS-182.
- Downgrade fixtures prove Stage/NDI/audio settings round-trip under Core while new premium sessions stay gated.

Residual: VRS-182 owns preflight UI/acknowledgement; remote/server auth never frozen.
