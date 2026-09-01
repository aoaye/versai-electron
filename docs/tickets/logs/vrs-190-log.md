# VRS-190 — Verify entitlement safety, privacy, compatibility, and recovery

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — in-repo verification matrix + cross-layer/privacy audits; packaged OS credential-store soaks residual (FS cache only today).

### Blast radius

| ADD                                              | Residual                                     |
| ------------------------------------------------ | -------------------------------------------- |
| `tests/helpers/entitlementVerificationMatrix.ts` | Packaged Win/mac/Linux OS secret-store soaks |
| Matrix / bypass / privacy / audit tests          | Hosted billing pen-test                      |
| Log platform residual table                      | Multi-hour packaged soak                     |

### Duplication

Grace, tamper, context isolation, freeze, downgrade, public-snapshot strip already covered by VRS-185–189 unit tests — compose into a matrix runner; do not copy implementation.

### Interface proposal

- Clock points: `t0`, `grace-1ms`, `grace`, `grace+1ms`, `rollback`
- `CAPABILITY_ENFORCEMENT_AUDIT` for every soft catalogue key
- `PRIVACY_FORBIDDEN_PATTERNS` for corpus scans
- Cross-layer: main `requireCapability*` / IPC deny with renderer store forged ALLOWED

### Test plan

P0 matrix + bypass + privacy → P1 audit + freeze/downgrade/grace → P2 old-client → document residual.

## Implementation Review

**Iteration 1 — CHANGES_REQUIRED**  
Missing residual platform table; misnamed old-client test; incomplete graceExact/grant-tamper; privacy corpus missing IPC path; freeze/downgrade not composed.

**Iteration 2 — PASS**  
Fixed matrix assertions (grace before/at/after, grant tamper, clientVersionMin), composed downgrade fixtures, IPC deny privacy scan, residual FS-only platform table. Bugbot: no bugs. Security: no medium+. Gates: typecheck/lint/test green.

| Dimension    | Verdict                  |
| ------------ | ------------------------ |
| UX           | PASS (verification-only) |
| Correctness  | PASS                     |
| Edge cases   | PASS                     |
| Performance  | PASS                     |
| Testing      | PASS                     |
| Architecture | PASS                     |
| Consistency  | PASS                     |

## Packaged / secure-storage residual

Entitlement cache is **filesystem under `app.getPath('userData')/entitlements`** (`FileEntitlementCacheStore`). No OS Keychain / DPAPI / Electron `safeStorage` wiring exists.

| Platform | Packaged secure-store result                                                                    | Recovery notes                                                              |
| -------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Linux    | Residual — FS cache only; automated virtual-clock + temp-dir matrix covers grace/tamper/context | Corrupt JSON cleared without extending premium (`entitlementCache.test.ts`) |
| Windows  | Residual — same FS contract; DPAPI not used                                                     | Same recovery path                                                          |
| macOS    | Residual — same FS contract; Keychain not used                                                  | Same recovery path                                                          |

Honest gap: OS credential-store soaks are **not** blocking CI; epic closes with documented residual rather than inventing secret-store wiring.

## Completion summary

Closed Epic 34 with an in-repo verification matrix (`tests/helpers/entitlementVerificationMatrix.ts`) plus suites for grace/tamper/Core invariant/old-client/downgrade composition, cross-layer NDI IPC bypass (renderer forgery ignored by main), privacy corpus (public snapshots, usage, CAPABILITY_DENIED IPC payloads), and a catalogue enforcement audit. Packaged Win/mac/Linux OS credential-store behaviour recorded as FS-only residual. Live-run freeze regressions remain in `runCapabilityFreeze.test.ts` (VRS-188).
