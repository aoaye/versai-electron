# VRS-189 — Add plan, allowance, and entitlement-status experiences

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — Settings Account surface + enriched preflight row; safe HTTPS openExternal IPC; usage observation type with empty observations (YAGNI meters UI).

### Blast radius

| Area      | Touch                                                                         |
| --------- | ----------------------------------------------------------------------------- |
| Shared    | product metadata (manageUrl, billingManagedBy); refreshAtMs; UsageObservation |
| Main      | `shell:openExternal` HTTPS + allowlist                                        |
| Settings  | Account section + search index                                                |
| Preflight | entitlements.snapshot enrichment                                              |
| Lock hint | Manage via IPC, not raw `<a href>`                                            |

### YAGNI

No live usage gauges until hosted metering; no checkout; no live-workspace upsells.

### Test plan

Lifecycle label mapping per fixture; safe URL accept/reject; public snap privacy; preflight detail enrichment.

## Implementation Review

**Iteration 1 — CHANGES_REQUIRED**  
Offline/stale not distinct (“Ready” + needs_online); fixture QA always visible in packaged Settings; freshness used issuedAtMs as nowMs (Bugbot). Security review: no medium+ issues.

**Iteration 2 — CHANGES_REQUIRED**  
Fixture UI gated; operational Offline/Stale labels + receivedAtMs. Remaining: IPC must refuse setFixtureScenario/select fixture when packaged; preflight offline/stale severity tests.

**Iteration 3 — PASS**  
IPC gates on `areEntitlementFixturesAllowed()`; preflight offline/stale warning tests added. Gates: typecheck, lint, full test suite green (flaky lyricEvidenceMatcher latency noted unrelated; re-run green).

| Dimension    | Verdict |
| ------------ | ------- |
| UX           | PASS    |
| Correctness  | PASS    |
| Edge cases   | PASS    |
| Performance  | PASS    |
| Testing      | PASS    |
| Architecture | PASS    |
| Consistency  | PASS    |

## Completion summary

Shipped Settings **Account** section (plan/lifecycle/operational status, context, freshness, denied capabilities, empty usage observations, org-admin guidance, Manage via safe IPC). CapabilityLockHint opens manage URLs through `shell:openExternal` (HTTPS + allowlist, operator-only). Public snapshot gained `refreshAtMs`, product `manageUrl`/`description`/`billingManagedBy`, and `usageObservations` (empty). Preflight `entitlements.snapshot` row summarizes provider metadata and warns on offline/stale/payment issues. Fixture scenarios are unpackaged-only (UI + IPC). Tests: `entitlementStatus.test.ts` plus settings search / IPC registration updates.
