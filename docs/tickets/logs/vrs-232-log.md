# VRS-232 — Secure local-control pairing, permissions, revocation, and audit

**Ticket:** VRS-232 | **Epic:** 39 | **Status:** Complete

## Design Review

**Date:** 2026-09-04 | **Tree:** `vrs-232` from `origin/main` at `6482e39`
**Verdict:** Proceed as scoped. Blockers VRS-186 / VRS-187 / VRS-231 are Complete.

### Blast radius

| Module                                                   | Change                                                       |
| -------------------------------------------------------- | ------------------------------------------------------------ |
| Replace `authPlaceholder.ts` → real auth                 | Pairing-gated control on loopback and LAN                    |
| **New** credential store / pairing / audit / permissions | Main-process security stack under `userData/local-control`   |
| `src/shared/localControl/**`                             | Scopes, pair wire types, LAN ack settings, schemas           |
| `localControlService.ts`                                 | Session auth+scopes; pair/auth gates; revoke drops sessions  |
| **New** IPC `localControl:*` + preload + VersaiAPI       | Pairing, inventory, revoke, audit, LAN exposure              |
| Settings Hub section                                     | Minimal Local Control UI (enable, LAN confirm, pair, revoke) |
| `settings.ts` handler                                    | Reject LAN bind without exposure acknowledgement             |
| `tests/unit/localControl/**`                             | Replay, brute force, scopes, revoke, clock, concurrent       |

**Must not touch:** Companion (VRS-233), Live store mutation, hosted accounts, MIDI/DMX.

### Decisions

1. **`/health` and `/discovery` stay intentionally public** (Companion findability). State, commands, queries, and subscriptions require auth.
2. **Auth required on loopback and LAN** — unpaired clients never get state or commands (tightens VRS-231 open loopback).
3. **Opaque bearer token** issued once at pair redeem; only `tokenHash`+salt at rest (scrypt); never logged.
4. **LAN bind** requires `lanExposureAcknowledgedAtMs`; settings normalize refuses `bindMode: 'lan'` without it. Disabling LAN/service does not touch presentation outputs.
5. **Scopes:** `observe` | `presentation` | `timers_messages` | `automation_admin` | `tests`. Mapped from command id namespace + `liveSafetyClass`. Registry growth does not widen stored grants.
6. **Read-only mode** = scopes `['observe']` only.
7. Reuse VRS-186 atomic JSON write pattern; compose with VRS-187 capabilities later (scopes first).

### Edge cases

Pairing replay (single-use), brute-force backoff (only while pairing active), scope escalation deny, per-client + revoke-all (drop WS), injectable clock for pairing + credential expiry, concurrent sessions within connection caps.

### Test plan

Unit tests with real `http`/`ws` plus isolated pairing/credential/permission/audit suites; injectable `nowMs` and temp dirs.

## Implementation Review — iteration 1

**Verdict:** CHANGES_REQUIRED

1. Live sessions ignored credential expiry after auth.
2. `enableLan` invented ack via `Date.now()`.
3. Pairing lockout counted failures with no active pairing (LAN DoS).
4. Unbounded `audit.jsonl`.
5. Settings missing live connection inventory.

## Implementation Review — iteration 2

**Verdict:** PASS

All five fixes verified. Gates green (typecheck/lint; 2424 tests). ACs met.

## Completion summary

Shipped pairing and authorization for the VRS-231 local control API:

- Short-lived single-use pairing codes → opaque bearer tokens hashed with scrypt at rest under `userData/local-control`.
- Permission scopes (`observe`, `presentation`, `timers_messages`, `automation_admin`, `tests`) enforced on command/query/subscribe; read-only pairing grants `observe` only.
- Auth required on loopback and LAN; `/health` and `/discovery` remain intentionally public.
- LAN enablement requires explicit acknowledgement showing bind addresses and firewall guidance; disable LAN without affecting presentation.
- Per-client and revoke-all drop live WebSocket sessions; privacy-safe audit with 512KB jsonl rotation.
- Session credential expiry enforced via injectable clock; Settings → Local Control for enable/pair/revoke/inventory.

**Gates:** `npm run typecheck`, `npm run lint`, `npm test` (2424 passed).
