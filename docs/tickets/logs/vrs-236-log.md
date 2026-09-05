# VRS-236 — Execute armed time-coded cues without surrendering clock authority

**Ticket:** VRS-236 | **Epic:** 39 | **Status:** In progress

## Design Review

**Date:** 2026-09-05 | **Tree:** `vrs-236` from `origin/main` at `5ab4edc`
**Verdict:** Proceed with hard MVP cut. Blockers VRS-174 / VRS-175 / VRS-188 / VRS-230 are Complete.

### Blast radius

| Area                                 | Change                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------- |
| **New** `src/shared/timecodeCues/**` | Sequence contracts, policies, pure `evaluateCueTick`, migrate, settings |
| **New** `src/main/timecodeCues/**`   | Profile store, scheduler service, tick on service clock                 |
| Production control                   | `cue.*` commands + feedback; snapshot cue fields                        |
| Capability                           | `integration.timecode_cues`                                             |
| Command bridge                       | Route `cue.*`; enrich snapshot with `serviceTimeUs` + cue status        |
| Settings → Local Control             | Minimal enable/arm/phase panel                                          |
| IPC / preload                        | `timecodeCues:*`                                                        |
| Tests                                | Virtual-clock matrix + arm/idempotency/loss fixtures                    |

### Decisions

1. **Clock authority:** Scheduler ticks on internal `nowServiceUs()` only; TC is observational via VRS-174 mappings.
2. **Arming:** Explicit per sequence per ACTIVE run; enable ≠ armed; no auto-arm on load/reconnect.
3. **MVP policies:** late `fire_within_grace` | `skip` | `cancel`; seek `suppress_refire`; loss `suspend_sequence`; no multi-cue catch-up.
4. **Fire path:** Always `executeLocalControlCommand` with `source: 'timecode'` + cue `idempotencyKey`.
5. **UI:** Settings strip only; automation workspace → VRS-237.
6. **Capability:** `integration.timecode_cues`; profiles survive downgrade on disk.
7. **Effects:** Prefer proving scheduler/idempotency even when some `live.*` remain stubbed.

### Edge cases

TC seek/loss must not mutate service clock; duplicate frames; late entry; day wrap; FREEWHEEL beyond policy → suspend; manual suspend; capability deny; wrong serviceRunId.

### Test plan

Unit: pure evaluateCueTick matrix (rates, wrap, drift, burst), arm gates, duplicate suppression, mapped uncertainty fail-closed, registry + migrate; full typecheck/lint/test gates.

## Implementation Review — Iteration 1

**Overall:** CHANGES_REQUIRED (bugbot / security)

Fixes applied:

- `serviceRunId` must match ACTIVE `snapshot.serviceRunId` at arm; tick auto-disarms on mismatch
- `tickOnce` fail-closes when `integration.timecode_cues` denied (disarm + stop tick)
- Settings UI arms only with `activeServiceRunId` from snapshot (no free-text run id)

## Implementation Review — Final

**Overall:** PASS (all seven dimensions)

Evidence: `npm run typecheck` PASS; `npm test` 399 suites / 2649 tests PASS; lint clean on changed paths.

## Completion summary

Shipped armed time-coded cue scheduler for Epic 39:

- Pure `evaluateCueTick` with late/seek/loss policies; catch-up deferred
- Main `CueSchedulerService` ticks on `nowServiceUs()` only; fires via `executeLocalControlCommand` (`source: 'timecode'`)
- `cue.*` production commands + feedback; capability `integration.timecode_cues`
- Arm bound to ACTIVE `serviceRunId`; capability revoke and run mismatch auto-disarm
- Settings Local Control strip; profiles under `userData/timecode-cues/`
- Virtual-clock unit matrix (frame rates, day wrap, bursts) + arm/idempotency/loss tests

Issues: free-text run id, sticky arm across run/capability change — fixed before PASS.
