# VRS-185 — Add entitlement providers, resolution, and context isolation

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — main-owned providers + resolver; renderer gets safe snapshots only.

### Blast radius

| Area           | Touch                                                                                        |
| -------------- | -------------------------------------------------------------------------------------------- |
| New shared     | `src/shared/entitlements/*` — envelope, errors, Core/fixture/hosted providers, pure resolver |
| Main           | `src/main/entitlements/entitlementService.ts` — packaged gate, singleton                     |
| IPC            | `handlers/entitlements.ts`, `registerIpcHandlers`, preload, `VersaiEntitlementsApi`          |
| Shared exports | `src/shared/types.ts`                                                                        |
| Tests          | `tests/unit/entitlements*.test.ts`                                                           |
| Depends on     | VRS-184 catalogue / `evaluateCapability` / `mergeCatalogueWithCoreBaseline`                  |

### Duplication check

No existing entitlement provider. Soft Epic 33 helpers stay until VRS-187. Reuse `FIXTURE_PRODUCT_MAPPINGS` and Core Free definitions; do not invent plan-name branching.

### Interface proposal

- `EntitlementSnapshotEnvelope` (full provider result; may carry signature/token fields)
- `PublicEntitlementSnapshot` (renderer-safe: decisions + product display; no tokens/signatures)
- `EntitlementProvider` (`core` | `fixture` | `hosted`) + structured `EntitlementProviderError`
- Pure `EntitlementResolver` with generation stamps, abort, context isolation
- Hosted adapter: timeout / retry-backoff / cancel / schema negotiation; no production issuer
- Fixture provider selectable only when `allowFixtureProviders === true` (`!app.isPackaged`)

### Edge cases

- Fresh install → Core provider, zero network
- Context switch → sync Core-clear of premium, then resolve new context; stale gen discarded
- Cancelled / timeout / unsupported envelope version → structured error, Core remains usable
- Fixture selection in packaged build → `fixture_forbidden`
- Hosted without endpoint → `provider_unavailable` (adapter contract only)

### Test plan

Unit (pure resolver/providers): Core offline, fixture scenarios, context switch, stale/out-of-order, cancel, timeout, unsupported version, fixture forbidden when disallowed. IPC wiring thin.

---

## Implementation Review — Iteration 1

**Date:** 2026-09-01  
**Quality gates:** `npm run typecheck`, `npm run lint`, `npm test` — all pass (1674 tests).

| Dimension    | Verdict                                                           |
| ------------ | ----------------------------------------------------------------- |
| UX           | PASS                                                              |
| Correctness  | PASS                                                              |
| Edge cases   | CHANGES_REQUIRED (hosted 4xx retry; unvalidated fixture scenario) |
| Performance  | PASS                                                              |
| Testing      | PASS                                                              |
| Architecture | PASS                                                              |
| Consistency  | PASS                                                              |

**Independent reviewers:** Bugbot — no bugs. Security — no medium+ issues. generalPurpose — CHANGES_REQUIRED.

---

## Implementation Review — Iteration 2

**Date:** 2026-09-01  
**Fixes:** Hosted adapter fails fast on `provider_unavailable`; fixture scenarios validated via `isFixtureEntitlementScenario` (resolver + IPC). Added non-retry unit test.

**Quality gates:** typecheck, lint, test — 1674 passed.

**Overall: PASS** (re-confirmed by independent reviewer)

---

## Completion Summary

Shipped entitlement providers and a generation-stamped resolver on top of VRS-184:

- Shared contracts under `src/shared/entitlements` (envelope, public snapshot, Core / fixture / hosted providers).
- Pure `EntitlementResolver` with context isolation (sync Core-clear on switch), abort, stale-response protection, and fixture gating via `allowFixtureProviders`.
- Main `entitlementService` uses `!app.isPackaged` for fixtures; IPC/preload expose safe snapshots only (`VersaiEntitlementsApi`).
- Hosted adapter: timeout, retry/backoff (transient only), cancel, schema/version negotiation; no production issuer.
- Unit tests cover Core offline, lifecycle fixtures, secret stripping, context switch, stale responses, timeout/cancel, unsupported version, fixture_forbidden, non-retry on 4xx.

Signature verification / offline cache remain VRS-186; UI `requireCapability` remains VRS-187.

---
