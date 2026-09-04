# VRS-231 — Implement the versioned local control API

**Ticket:** VRS-231 | **Epic:** 39 | **Status:** Complete

## Design Review

**Date:** 2026-09-04 | **Tree:** `vrs-231` from `origin/main` at `cc76b3c`
**Verdict:** Proceed as scoped.

### Blast radius

| Module                                      | Change                                                                                         |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **New** `src/shared/localControl/**`        | Protocol version, wire schemas, settings normalize, health/discovery, backpressure, rate limit |
| **New** `src/main/localControl/**`          | HTTP+WS service, session, auth placeholder, command bridge stub, state provider stub           |
| `src/shared/types.ts` / `src/main/store.ts` | `localControl` settings (off by default)                                                       |
| `src/main/index.ts`                         | Start/stop lifecycle                                                                           |
| `src/main/ipc/handlers/settings.ts`         | Rebind on settings update                                                                      |
| `package.json`                              | Direct `ws` dependency                                                                         |
| `tests/unit/localControl/**`                | Off-by-default, handshake, limits, backpressure, reconnect                                     |

**Must not touch:** Pairing UX (VRS-232), Companion module (VRS-233), MIDI/DMX, renderer stores, rendererOrigin port.

### Decisions

- One HTTP server + WS upgrade on `/ws`; default port **18981**; loopback `127.0.0.1`; LAN `0.0.0.0` only when explicit.
- Loopback open-mode for commands until VRS-232; LAN hello/health only — commands return `auth_required`.
- Command execution stubs with VRS-230 validation + `accepted_not_wired` / query-from-snapshot; no Live store mutation.
- Auth/pairing is a placeholder seam only.

### Edge cases

Off by default, version reject, pre-handshake commands, oversized/malformed frames, duplicate idempotency, rate limit, slow client gap, rapid reconnect, clean shutdown/restart.

### Test plan

Unit tests with real `http` + `ws` clients against the service in Node Jest project.

## Implementation Review — iteration 1

**Verdict:** CHANGES_REQUIRED

- Backpressure/seq corruption risk; gap meta must use `sendImmediate` + reserve capacity.
- Reject WS upgrades while `stopping`.
- Bound idempotency cache (FIFO).
- Partial `localControl` settings must deep-merge (`mergeLocalControlSettings`).
- LAN `unsubscribe` must require auth like other control messages.
- `outboundQueueCapacity` minimum 3.
- Add rapid-reconnect test.

## Implementation Review — iteration 2

**Verdict:** CHANGES_REQUIRED

Prior fixes verified. Residual: non-sequenced frames still went through `BoundedOutboundQueue.push` and could silently drop sequenced snapshots without emitting `gap`.

## Implementation Review — iteration 3

**Verdict:** CHANGES_REQUIRED

Enqueue fix (sequenced-only queue + `sendImmediate` for control) sound; gates green. Soft-cap gap/backpressure and control-vs-queue behaviour still untested → Testing CHANGES_REQUIRED.

## Implementation Review — iteration 4

**Verdict:** CHANGES_REQUIRED

Tests added and passing; lint failed on missing return type in `collectMessages` helper.

## Implementation Review — iteration 5

**Verdict:** PASS

All seven dimensions PASS. Lint/typecheck green; localControl suite 10/10; full suite 2390 passed. Soft-cap gap/backpressure + ping/pong non-eviction + subscribe snapshot covered. No pairing/Companion scope creep.

## Completion summary

Shipped the versioned local control API as a main-process HTTP + WebSocket service over VRS-230:

- **Shared** (`src/shared/localControl/**`): protocol v1 (port 18981), settings normalize/merge, Zod wire schemas with forbidden-key checks, health/discovery builders, `BoundedOutboundQueue`, `SlidingWindowRateLimiter`.
- **Main** (`src/main/localControl/**`): `LocalControlService` (`/health`, `/discovery`, `/ws`), auth placeholder (loopback open; LAN → `auth_required`), command bridge stub (VRS-230 validate + `accepted_not_wired`), injectable state provider.
- Wired into app settings, store defaults, settings IPC rebind, and main lifecycle. Direct `ws` dependency.
- Outbound policy: only `snapshot`/`event` enter the bounded queue; control/result/error use `sendImmediate`. Soft-cap drops emit honest `gap`/`backpressure` with the dropped frame’s seq. Idempotency cache bounded at 512 FIFO.
- Tests cover off-by-default, handshake, LAN auth, reconnect, soft-cap gaps, control non-eviction, subscribe snapshot, malformed frames, idempotent replay.

**Divergences from early plan:** none material; review loop tightened backpressure honesty and added merge/settings + soft-cap tests that were not spelled out in the original plan steps.

**Gates:** `npm run typecheck`, `npm run lint`, `npm test` (2390 passed).
