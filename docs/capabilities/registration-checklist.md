# Capability registration checklist (VRS-187)

Every premium capability must declare the following **before** shipping an activation path.

## Required fields

| Field                        | Meaning                                                                |
| ---------------------------- | ---------------------------------------------------------------------- |
| **Key**                      | Stable namespaced key (e.g. `integration.ndi`)                         |
| **Owning enforcement layer** | Main/domain module that calls `requireCapability` (security boundary)  |
| **Renderer guards**          | UX-only explain/disable surfaces (never the sole gate)                 |
| **Unavailable behaviour**    | Catalogue `deny` / `degrade` / `hide`                                  |
| **Scopes**                   | Grant scopes supported                                                 |
| **Test obligations**         | Named tests that prove owning-layer enforcement + Core Free unaffected |

## Registered production keys (Epic 33)

### `integration.ndi`

- **Owning layer:** `src/main/ipc/handlers/ndi.ts` (`ndi:start` → `requireCapabilityNow`); service also refuses start when capability flag is false
- **Renderer:** Settings Outputs / Output Manager + `CapabilityLockHint`
- **Unavailable:** deny
- **Scopes:** user, device, organization, service_run
- **Tests:** `ndi IPC capability gate` — start denied when not ALLOWED; Core Free live/authoring ungated

### `outputs.stage.multiProfile`

- **Owning layer:** `src/main/entitlements/stageCapabilityGate.ts` via `stage:open` and `stage:openRoute`
- **Renderer:** `OutputsSection` (`canEnableAnotherRoute`, Add Stage route lock), Output Manager
- **Unavailable:** deny
- **Scopes:** user, organization, service_run
- **Tests:** `stageCapabilityGate` — second open Stage route rejected without capability; first/reopen allowed; null decision is UNKNOWN not purchase CTA

### `audio.routing.multichannel`

- **Owning layer:** `src/renderer/src/audio/audioRoutingEngine.ts` (`activate`) — no main audio service yet
- **Renderer:** `AudioRoutingMatrix`, `useAudioRoutingHydrate`
- **Unavailable:** deny
- **Scopes:** user, device, organization, service_run
- **Tests:** `AudioRoutingEngine.activate entitlement gate` — activation denied without capability; profiles retained when disabled

## Rules

1. Do not branch on plan/SKU names.
2. Renderer checks prevent doomed requests; main/domain enforces.
3. UNKNOWN / connectivity reasons must not show purchase messaging.
4. Core Free keys in `coreBaseline.ts` must remain ungated.
