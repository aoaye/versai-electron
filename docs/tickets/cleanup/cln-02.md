### CLN-02 — Fix pre-service countdown timer & StageApp gradient

**Epic:** Consolidation & Clean-up (Wave 1)
**Status:** Not started
**Blocked by:** None
**Blocks:** None

### Background

1. `stageRuntimeService.ts:23-25` passes `getServiceClockSnapshot().serviceMs` as `nowServiceMs` to `applyStageCountdownCommand`, `computeCountdownDisplay`, and `applyStageMessageCommand`. When no Service Run is `ACTIVE` (e.g., pre-service countdown), `serviceMs` is `null`, so clicking Start silently sets `state: 'idle'` and stage messages never auto-expire.
2. `StageApp.tsx:109-113` renders a hardcoded top black gradient over every Stage profile (tainting transparent/custom backgrounds) and overrides `wall_clock`/`service_elapsed` formatting instead of using `selectors.ts`.

### Proposal

- Use monotonic/wall-clock ms (`Date.now()`) in `stageRuntimeService` for countdowns and message TTLs while keeping `serviceMs` only for `service_elapsed`.
- Remove the hardcoded top gradient from `StageApp.tsx` and use `selectWallClock` / `selectServiceElapsed` from `src/shared/stageProfiles/selectors.ts`.

### Acceptance criteria

- [ ] Starting a countdown timer and posting an expiring stage message work when no Service Run is active.
- [ ] `StageApp` renders transparent/custom profiles without the top black gradient.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit tests pass.
