# VRS-186 — Cache signed entitlements for safe offline operation

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — main-owned verified cache; pure verify/grace/clock in shared.

### Blast radius

| Area       | Touch                                                                                |
| ---------- | ------------------------------------------------------------------------------------ |
| Shared     | `signing` / trust-store / offline evaluate; extend error codes                       |
| Main       | `entitlementCacheStore` (atomic FS, context-partitioned); wire into service/resolver |
| Tests      | virtual-clock + real temp-dir corruption/tamper/rotation fixtures                    |
| Depends on | VRS-185 envelopes, resolver `now` injection                                          |

### Duplication check

Reuse autosave/artifactInstall atomic rename pattern. No existing signing utilities — greenfield Ed25519 via `node:crypto`. Do not store envelopes in electron-store. Never persist `accessToken`.

### Interface proposal

- `canonicalize` + Ed25519 sign/verify; public trust keys only
- `MAX_OFFLINE_GRACE_MS` = 60 days client cap
- `EntitlementCachePort` + FS store under `userData/entitlements/`
- Resolver: on verified fetch → cache; on transient failure → last verified if within grace; clock rollback → needs-online Core

### Edge cases

Tamper/wrong context/unknown key/corrupt/atomic interrupt → invalidate premium, Core remains. Key rotation with overlap. Clock rollback vs leap/DST (tolerance). Revoked device on verified refresh.

### Test plan

Unit: sign/verify, tamper, grace boundary, refresh-failure retain, clock rollback, rotation overlap, context isolation, corrupt recovery.

---
