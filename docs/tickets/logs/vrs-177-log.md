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
