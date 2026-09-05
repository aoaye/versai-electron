# VRS-235 — Add guarded DMX, Art-Net, and sACN lighting cues

**Ticket:** VRS-235 | **Epic:** 39 | **Status:** In review

## Design Review

**Date:** 2026-09-04 | **Tree:** `vrs-235` from `origin/main` at `da13328`
**Verdict:** Proceed with hard MVP cut. Blockers VRS-187 / VRS-230 are Complete. No existing lighting code.

### Blast radius

| Area                                    | Change                                                                      |
| --------------------------------------- | --------------------------------------------------------------------------- |
| **New** `src/shared/lightingControl/**` | Endpoints, looks, universe validation, migrate, settings, adapter contracts |
| **New** `src/main/lightingControl/**`   | Profile store, service, Art-Net + sACN adapters, rate limit, fail-safe      |
| Production control                      | `lighting.*` commands + feedback events                                     |
| Capability                              | `integration.lighting`                                                      |
| Settings → Local Control                | Lighting panel                                                              |
| IPC / preload                           | `lightingControl:*`                                                         |
| Tests                                   | Unit + fake adapter fixtures                                                |
| Docs                                    | `docs/local-control/lighting-verification.md` — honest production claims    |

### Decisions

1. **Protocols:** Art-Net + sACN (E1.31) output claimed when sustained matrix docs exist; **direct DMX** = interface stub `unsupported` only (not production).
2. **No raw packets from UI** — only `lighting.apply_look` / blackout / release / arm / disarm / test via VRS-230 (settings admin IPC is MIDI-parallel for arm/test/profile edit).
3. **Disarmed by default**; enable ≠ armed; Live test blocked unless armed.
4. **Universe numbering:** protocol-native only; no Art-Net↔sACN aliasing; channels 1–512.
5. **Fail-safe default:** release/blackout on adapter/NIC loss after grace; never block presentation.
6. **Rate:** ≤40 Hz/universe coalesce; failures are `rate`/`internal`, not throw into Live.
7. **Capability:** `integration.lighting` gates admin; profiles survive downgrade on disk.
8. **Preview:** resolve look → buffer without UDP.

### Edge cases

Out-of-range universe/channel; apply while disarmed; test TTL; NIC loss; stale lookId; capability deny; merge priority documentation; distinct from `live.blackout`.

### Test plan

Unit validation, migrate, arm/test gates, fake adapter crash isolation, packet builders, rate coalesce; documented sustained matrix (not CI hardware).

## Implementation Review — Iteration 1

**Overall:** CHANGES_REQUIRED

Fixes applied:

- `ensureLoaded` / refuse mutate before load; sync `lighting.test` fails closed
- Rate coalesce schedules flush for final frame
- Capability via entitlement gate (no `?? true`); settings enable gated
- `lighting.*` local-control scope → `automation_admin`
- Non-loopback UDP denied when platform unclaimed; verification doc honesty

## Implementation Review — Iteration 2

**Overall:** CHANGES_REQUIRED (bugbot / security / generalPurpose)

Fixes applied:

- Cancel coalesce on disarm/disable; gate deferred `emitFrame`
- `getEnrichedProductionStateSnapshot` for commands, queries, WS snapshots
- Fail-safe release may blackout when disabled (`allowWhenDisabled` / `forceEmit`)
- Arm requires enable; armed cleared on disable; load clears arm when profile disabled
- Production claim always `false` until sustained matrix; maxHz clamped to ≤40; coalesce on fades
- Fail-safe hold/release in settings UI; `status.lighting` query; expanded unit tests

## Implementation Review — Iteration 3

**Overall:** CHANGES_REQUIRED → fixed entitlement throw in enriched snapshot (try/catch fail-closed)

## Implementation Review — Final

**Overall:** PASS (all seven dimensions)

Evidence: `npm run typecheck` PASS; lighting/localControl/midiControl suites PASS; full `npm test` 394 suites / 2598 tests PASS.

## Completion summary

Shipped guarded lighting control for Epic 39:

- Shared lighting types, validation, Art-Net/sACN packet builders, migrate, capability `integration.lighting`
- Main profile store + service with arm/test gates, ≤40 Hz coalesce+flush, fail-safe release/hold, DMX unsupported stub
- VRS-230 `lighting.*` commands + feedback; command bridge + live enriched snapshot
- Settings → Local Control lighting panel (enable/arm/fail-safe/endpoints/guarded test)
- Honest verification matrix: no platform production-claimed; non-loopback UDP denied
- Unit coverage for arm/disable, Live test, coalesce drop, non-loopback, feedback query, scopes

Issues encountered: coalesce after disarm, sticky arm while disabled, static lighting feedback, entitlement gate throwing in unit tests without Electron — all fixed before PASS.
