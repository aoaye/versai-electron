# VRS-184 — Define the capability catalogue and entitlement decision contract

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — shared contract only (no providers/UI).

### Blast radius

| Area           | Touch                                                                                     |
| -------------- | ----------------------------------------------------------------------------------------- |
| New            | `src/shared/capabilities/*` — keys, catalogue, Core baseline, grants, evaluator, fixtures |
| Shared exports | `src/shared/types.ts` re-exports                                                          |
| Tests          | `tests/unit/capabilities*.test.ts`                                                        |
| Docs           | ticket + log; soft-unblocked keys from Epic 33 registered as fixtures                     |

### Duplication check

Existing soft helpers (`isNdiStartAllowed`, etc.) stay; this ticket defines the catalogue/evaluator they will call via VRS-187. No plan-name conditionals. No checkout/prices.

### Interface proposal

- `CAPABILITY_CATALOGUE_FORMAT_VERSION`
- `CapabilityDefinition` (boolean | quantity | consumable; scopes; Core Free flag; unavailable behaviour)
- `EntitlementGrant` + `EntitlementContext` + `EntitlementDecision` (`ALLOWED`/`DENIED`/`UNKNOWN` + reason codes)
- `CORE_FREE_BASELINE` — compiled invariant set
- `evaluateCapability(...)` pure function with deterministic precedence
- `PRODUCT_CAPABILITY_FIXTURES` — Production keys + representative future keys (no feature impl)

### Edge cases

- Unknown premium key → DENIED/UNKNOWN fail-closed for creation; Core never reduced
- Newer catalogue fields ignored (forward-compatible)
- Invalid/downloaded product map cannot strip Core Free
- Scope mismatch → DENIED with `scope_mismatch`
- Quantity/consumable exhaustion → `quota_exhausted`

### Test plan

Unit: precedence, scope, limits, unknown keys, schema versions, Core invariants, fixture key presence.

---

## Implementation Review — Iteration 1

**Date:** 2026-09-01  
**Quality gates:** `npm run typecheck`, `npm run lint`, `npm test` — all pass (1663 tests).

| Dimension    | Verdict |
| ------------ | ------- |
| UX           | PASS    |
| Correctness  | PASS    |
| Edge cases   | PASS    |
| Performance  | PASS    |
| Testing      | PASS    |
| Architecture | PASS    |
| Consistency  | PASS    |

**Independent reviewers:** Bugbot — no bugs. generalPurpose — overall PASS (spot-checked surface).

**Non-blocking notes:** cover `clientVersionMax` / subjectId in a follow-up if desired; VRS-185 must always run `mergeCatalogueWithCoreBaseline` before evaluate; do not commit `tsconfig.web.tsbuildinfo`.

**Overall: PASS**

---

## Completion Summary

Shipped the shared capability catalogue and pure entitlement evaluator under `src/shared/capabilities`:

- Versioned catalogue (`formatVersion` 1) with Core Free baseline (authoring, local playback/export/recovery, clear/black/logo, manual Live navigation) that cannot be stripped by a downloaded catalogue.
- Production definitions + fixtures for Epic 33 soft keys (`outputs.stage.multiProfile`, `integration.ndi`, `audio.routing.multichannel`) plus local AI, cloud collaboration, org publishing, remote AI allowance, and stage route limits.
- Opaque product mapping fixtures (`product:core-free`, `product:production-pro-fixture`) with no plan-name / price fields.
- Pure `evaluateCapability` / `isCapabilityAllowed` returning `ALLOWED` | `DENIED` | `UNKNOWN` with machine-readable reasons (scope, expiry, quota, unsupported client, unknown key, core baseline).
- Unit coverage in `tests/unit/capabilities.test.ts`; re-exported from `src/shared/types.ts`.

No providers, UI gates, or prices (VRS-185/186/187). Soft capability helpers remain until VRS-187 wires `requireCapability`.

**Issues:** Initial tests imported soft keys from the capabilities barrel before they were re-exported (undefined keys → UNKNOWN). Fixed by re-exporting Epic 33 constants from `capabilities/index.ts` and hardening `def.scopes` checks.

---
