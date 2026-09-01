# VRS-187 — Centralize capability enforcement and explanatory UI

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — domain requireCapability + renderer explain/lock; migrate Epic 33 soft gates.

### Blast radius

| Area     | Touch                                                                     |
| -------- | ------------------------------------------------------------------------- |
| Shared   | `requireCapability`, explanation DTO, IPC capability error shape          |
| Main     | NDI service sync from entitlements; `stage:openRoute` multi-route gate    |
| Renderer | entitlement store/hook; CapabilityLockHint; migrate soft `true` hardcodes |
| Docs     | capability registration checklist                                         |
| Tests    | enforce helpers, Core Free invariants, migration of soft gates            |

### Duplication check

Reuse VRS-184 evaluator + VRS-185 snapshot. Soft helpers become thin wrappers over decisions. No plan/SKU branching.

### Interface proposal

- `CapabilityExplanation` + `requireCapability` / `isCapabilityDecisionAllowed`
- `IpcResponse.error.capability` optional payload
- `useEntitlementStore` + `useCapabilityDecision(key)`
- Accessible non-modal lock hint (title + aria-describedby; no focus trap)

### Edge cases

UNKNOWN/offline ≠ purchase messaging. Core Free keys never denied by product gates. Live shortcuts unchanged. Renderer bypass still blocked in main for NDI/stage.

### Test plan

Unit: explanation mapping, requireCapability throw/IPC shape, Core Free always allowed, soft-key migration uses decisions.

---

## Implementation Review — Iteration 1

**Date:** 2026-09-01  
**Verdict:** CHANGES_REQUIRED

- `stage:open` bypassed multi-route gate (only `openRoute` gated).
- Null decision risked purchase-like deny messaging.
- Missing owning-layer tests for NDI deny + second Stage route.
- Stage API typed `Promise<void>`; renderer ignored CAPABILITY_DENIED; NDI switch/lock UX gaps.

---

## Implementation Review — Iteration 2

**Date:** 2026-09-01  
**Fixes:** Shared `assertStageMultiRouteAllowed` on `stage:open` + `openRoute`; null → UNKNOWN; NDI/Stage owning tests; IpcResponse + open sync handling; Settings NDI off-when-locked; open-before-persist for Stage routes; audio activate tests; lock `aria-describedby`.

**Overall: PASS** (bugbot medium: enabled-before-open — fixed; security: no medium+; generalPurpose PASS)

---

## Completion Summary

Centralized capability enforcement for Epic 33 soft keys and future premium gates:

- Shared `requireCapability` / `CapabilityExplanation` / `CAPABILITY_DENIED` IPC payload; UNKNOWN/offline never framed as purchase CTAs.
- Main gates: NDI `ndi:start` + service capability flag; Stage multi-route via `stageCapabilityGate` on both `stage:open` and `stage:openRoute`.
- Renderer: entitlement store sync, `CapabilityLockHint`, migrated soft `true` hardcodes for NDI / Stage multi-route / audio routing.
- Registration checklist documents owning layers and test obligations.
- Tests: enforce helpers, Core Free invariants, stage gate, NDI IPC deny, audio activate deny.

Residual non-blocking: OutputConfigModal toast-only on relocate deny; audio routing remains renderer-owned until a main audio service exists. Mid-run freeze → VRS-188.
