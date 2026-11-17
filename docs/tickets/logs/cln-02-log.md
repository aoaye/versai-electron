# CLN-02 — Fix pre-service countdown timer & StageApp gradient

## Completion Summary

- Decoupled `stageRuntimeService.ts` countdown and message expiry timestamps from `serviceClock.serviceMs` (`nowTimerMs()` using `Date.now()`), keeping `serviceMs` only for `service_elapsed`.
- Removed the hardcoded top black gradient from `StageApp.tsx` and replaced the inline `wall_clock`/`service_elapsed` formatting with `selectWallClock`/`selectServiceElapsed` from `src/shared/stageProfiles`.
- Verified `npm run typecheck` (0 errors) and `stageTimers.test.ts`, `stageMessages.test.ts`, `stageProfileCompositor.test.tsx` (10/10 tests passed).

- **Blast radius:**
  - `src/main/stageRuntime/stageRuntimeService.ts` (countdown & message TTL clock)
  - `src/renderer/src/StageApp.tsx` (remove hardcoded top black gradient; use `selectWallClock` / `selectServiceElapsed` from `src/shared/stageProfiles/selectors.ts`)
- **Duplication check:** `selectWallClock` and `selectServiceElapsed` already exist in `src/shared/stageProfiles/selectors.ts`; `StageApp.tsx` was duplicating `formatServiceElapsed`.
- **Edge cases:**
  - Pre-service countdowns and stage messages must work when `getServiceClockSnapshot().serviceMs === null`.
  - `service_elapsed` widget continues to use `serviceClock.serviceMs` when a service run is active.
- **Test plan:** `tests/unit/stageTimers.test.ts`, `tests/unit/stageMessages.test.ts`, `tests/unit/stageProfileCompositor.test.tsx`, `npm run typecheck`.
