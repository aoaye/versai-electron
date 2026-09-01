# VRS-177 Log

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — blockers satisfied (VRS-054, VRS-058, VRS-174, VRS-176 Complete/merged).

### Blast radius

| Area              | Files                                                                                        |
| ----------------- | -------------------------------------------------------------------------------------------- |
| Window lifecycle  | `windowManager.ts`, `outputs.ts` handlers, preload, `versaiApi.ts`                           |
| Settings / routes | `types.ts` (`StageRoute[]`), `settingsStore`, `OutputsSection`, migrate from `outputs.stage` |
| Payload sync      | `outputPayloads.ts`, `useOutputPayloadSync.ts`, `openEnabledOutputs.ts`, `StageApp.tsx`      |
| Timers / messages | New shared domains + main-process state; `presentationStore` timer UI rewired                |
| Hotplug           | `useDisplayHotplug.ts` — stage policy inverted (retain binding, mark unavailable)            |
| Service clock     | Push elapsed/countdown on payload OR read-only snapshot for output windows                   |
| Capability        | Route-count gate using `outputs.stage.multiProfile` (soft until VRS-187)                     |
| Tests             | hotplug, output sync, multi-window unit; e2e + perf per AC                                   |

Callers: Audience/Stream paths must stay isolated from stage route failures.

### Duplication check

Do not duplicate VRS-176 profile/widget model. Extend routing and runtime domains only. Timer interval in
`presentationStore` must migrate to ServiceClock-backed state — do not keep parallel countdown sources.

### Interface proposal

```typescript
interface StageRoute {
  id: string
  profileId: string
  displayId?: number
  enabled: boolean
  bindingStatus: 'available' | 'disconnected' | 'error'
}

interface StageCountdown {
  id: string
  label: string
  targetServiceMs: number | null // or duration + startedAtServiceMs
  state: 'idle' | 'running' | 'paused' | 'expired'
  overrunPolicy: 'stop' | 'count_up'
}

interface StageOperatorMessage {
  id: string
  text: string
  priority: number
  targetProfileIds: string[] | 'all'
  expiresAtServiceMs?: number
}
```

IPC: `stage:openRoute`, `stage:closeRoute`, `stage:sync-payload` with `{ routeId, payload }` or channel per route.

### Edge cases

- Second route without multiProfile → block activation, keep saved routes
- Display disconnect mid-service → binding retained, window closed, alert, no Audience takeover
- Reconnect same display id → restore last committed Live snapshot (not Preview)
- Slow stage renderer → must not block audience sync (bounded/isolated delivery)
- Window recreate → countdown/message state from main, not presentationStore interval
- ServiceClock IPC operator-only today → inject timer/elapsed fields on StagePayload from control sync
- Core Free: exactly one enabled route; library profiles preserved

### Test plan

- Unit: route migration, payload per route, message targeting/expiry, service-time countdown math, hotplug retain-binding
- Component: operator timer controls, disconnect alert UX
- Integration: two routes different profiles; stage failure does not affect audience payload timing
- E2e: open two stage windows, message to one profile, disconnect/reconnect
- Perf: four synthetic stage routes within budget (ticket AC threshold TBD in implementation)

### VRS-187 soft-unblock

Same as VRS-176: route-count gate with stable key; domain `requireCapability` lands in VRS-187.

## Implementation iteration 1

**Date:** 2026-09-01

### Shipped

- **Shared:** `stageRoutes/`, `stageTimers/`, `stageMessages/`, `stageRuntime/types`
- **Main:** Map-based `stageWindows` in `windowManager.ts`; route IPC in `outputs.ts`; `stageRuntimeService` + handlers
- **Preload/API:** `stage.sendRouteSyncPayload`, `openRouteWindow`, `closeRouteWindow`, `stageRuntime` namespace
- **Settings:** `AppSettings.stageRoutes` hydrate/migrate in `settingsStore`; legacy `outputs.stage` synced via `stageRouteSync`
- **Payload:** `StagePayload.routeId`, per-route `buildStagePayloadForRoute`; fan-out in `useOutputPayloadSync`
- **Hotplug:** Stage routes retain binding + `bindingStatus: disconnected`; reconnect reopens enabled routes
- **Timer:** Workspace header controls call main `stageRuntime`; audience/preview read `stageRuntimeStore`
- **Stage renderer:** `serviceElapsedMs` from payload (removed broken ServiceClock poll); `routeId` query filter
- **UI:** Stage routes + operator message posting in `OutputsSection`
- **Tests:** `stageRoutes.test.ts`, `stageTimers.test.ts`, updated `useDisplayHotplug.test.tsx`
- **Gates:** typecheck, lint, 1619 tests pass

### Remaining before PR

- Implementation review (bugbot + generalPurpose per agentic-review)
- Multi-window e2e / four-route perf AC (may defer documented thresholds)
- Service-event audit record for operator messages when run ACTIVE
- Resume/add/subtract timer controls in UI (IPC exists; header presets use start/pause/reset only)

## Implementation review — iteration 1

**Verdict:** CHANGES_REQUIRED

Findings (bugbot + generalPurpose):

- Stage `serviceElapsedMs` / message expiry frozen when countdown idle (1Hz poll gated)
- Disable route left window open
- `outputs`-only updates desynced `stageRoutes`
- Open/reconnect did not force Live snapshot push
- Core Free soft-disabled without ticket AC update; four-output perf only synthetic
- Targeted messages leaked via `snapshot.operatorMessage` fallback (caught on re-review)

## Implementation iteration 2

**Date:** 2026-09-01

Fixes:

- Always-on 1Hz `stageRuntime` poll (`getSnapshot` + `clear_expired`)
- `openStageRouteAndSync` after enable/reconnect/boot
- Close window on route disable; bidirectional `outputs` ↔ primary route sync
- Full timer controls (pause/resume/+30/−30/reset/clear); multi-select message targets
- Service-event audit for message/timer/route disconnect/reconnect/reassign
- Message targeting: runtime-authoritative; no snapshot fallback; regression with poisoned snapshot + production profile
- Ticket AC: soft-unblock until VRS-187; synthetic &lt;50ms builder budget as agreed v1 gate

## Implementation review — iteration 2

**Verdict:** PASS (all dimensions)

Security review: no medium+ findings (operator-gated `stageRuntime` IPC).
Gates: `npm run typecheck`, `npm run lint`, `npm test` — **1622** passed.

## Completion summary

VRS-177 ships multi-route Stage outputs: each `StageRoute` binds a VRS-176 profile to a display; main owns N Stage windows and service-clock countdown/message state; operator UI covers routes, timers, and targeted messages; hotplug retains bindings and restores Live (not Preview) on reconnect. Core Free multi-route entitlement remains soft-unblocked until VRS-187; full four-output frame/memory e2e deferred per ticket out of scope.

Issues resolved during review: frozen elapsed/expiry without timer, message leak across profiles, route disable leaving windows open, settings desync between legacy stage output and routes, missing Live resync after open.
