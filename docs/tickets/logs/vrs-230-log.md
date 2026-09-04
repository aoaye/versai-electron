# VRS-230 — Define the production action, command, cue, and feedback model

**Ticket:** VRS-230 | **Epic:** 39 | **Status:** Complete

## Design Review

**Date:** 2026-09-04 | **Tree:** `vrs-230` from `origin/main` at `e68f018`
**Verdict:** Proceed as scoped.

### Blast radius

| Module                                    | Change                                                                                      |
| ----------------------------------------- | ------------------------------------------------------------------------------------------- |
| **New** `src/shared/productionControl/**` | Versioned registry, targets, results, feedback, cues, request validation, idempotency cache |
| `src/shared/index.ts`                     | Re-export barrel                                                                            |
| `tests/unit/productionControl/**`         | Registry, results, targets, idempotency, feedback, cues                                     |
| Ticket docs                               | Status + log                                                                                |

**Must not touch:** WebSocket/HTTP (VRS-231), pairing (VRS-232), MIDI/DMX/timecode adapters (VRS-234–236), renderer store mutation paths, Live hot path.

### Duplication check

- Adapt VRS-094 domain actions (`take`, `next`, `previous`, clear/black/logo) via declared `domainAction` mappings — do not reimplement go-live.
- Capability keys from VRS-184 Core Free (`core.live.*`).
- Cue triggers cite VRS-174 `ServiceTimeUs` / mapped external observation — never promote external clock to authority.
- Successful effects later emit VRS-161 `OPERATOR_ACTION` facts; this ticket only defines intent/result contracts.
- Do not conflate with audio bus `CUE`, lyric `cuePreview`, or editor document commands.

### Interface proposal

- `PRODUCTION_CONTROL_REGISTRY_VERSION = 1`
- `ProductionCommandDefinition` / `ProductionQueryDefinition` / `ProductionEventDefinition`
- `ProductionCommandRequest` + `ProductionCommandResult` (failure taxonomy)
- `ProductionTargetRef` + pure `resolveProductionTarget`
- `ProductionFeedbackValue` derived from `ProductionStateSnapshot` only
- `ProductionCue` with service-time or mapped-external trigger
- `ProductionIdempotencyCache` for non-repeatable commands
- `buildProductionControlRegistry()` catalogue for v1 surface

### Edge cases

Malformed params, unknown command, duplicate idempotency key, stale/missing target, capability denied, unavailable, rate, timeout, cancellation, rapid fire, feedback must not enqueue commands, manual UI independent of registry.

### Test plan

Unit tests under `tests/unit/productionControl/` covering registry completeness, failure taxonomy, target resolve, idempotency, feedback purity, cue trigger validation.

## Implementation Review — iteration 1

**Date:** 2026-09-04
**Verdict:** CHANGES_REQUIRED

Vacuous invariant helpers and fail-open unknown capability. Fixed in iteration 2.

## Implementation Review — iteration 2

**Date:** 2026-09-04
**Verdict:** PASS (all 7 dimensions)

Replaced stubs with `assertFeedbackDerivedFromState`, real `manualCommandsRemainAuthoritative`,
`cueTriggerUsesServiceTimeAuthority`. Capability unknown fails closed. Soft fixture proves
`automation_unavailable`. Timeout/internal factories added. Quality gates: typecheck, lint,
2362 tests pass.

## Completion summary

**Date:** 2026-09-04

Shipped `src/shared/productionControl/` — versioned registry of production commands, queries,
events, cues, targets, results, feedback, idempotency cache, and pure request validation. v1
commands adapt Preview/Take/nav/clear/black/logo/agenda/timers/service boundaries to Core Free
capability keys and VRS-161 operator-action kinds. No network transport or store mutation
(deferred to VRS-231+). Unit tests cover malformed, duplicate, stale, denied, unknown capability,
cancelled, rate-limited, and automation-degraded cases.
