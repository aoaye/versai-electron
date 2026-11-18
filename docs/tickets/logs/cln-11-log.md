# CLN-11 — Introduce unified `OperatorCommandBus` & wire Local Control

## Design Review

- **Reviewer:** Independent `self` subagent (`e0e4cb7c`)
- **Blast radius:**
  - **Main:** `src/main/localControl/commandBridge.ts`, `src/main/localControl/stateProvider.ts`, new `src/main/localControl/rendererCommandBridge.ts`, `src/main/index.ts`, `src/main/menu.ts`, `src/main/ipc/handlers/window.ts`, `src/main/ipc/handlers/operatorBus.ts`, `src/main/ipc/registerIpcHandlers.ts`, callers in `localControlService.ts`, `midiControlService.ts`, `automationWorkspaceService.ts`, `cueSchedulerService.ts`.
  - **Preload / Shared:** `src/shared/ipc/versaiApi.ts` (`VersaiWindowApi` -> `Promise<IpcResponse<...>>` + `OperatorBusApi`), `src/preload/index.ts`, `src/shared/productionControl/` or `src/shared/operatorCommands.ts`.
  - **Renderer:** `src/renderer/src/commands/operatorCommandBus.ts`, `src/renderer/src/components/workspace/TitleBar.tsx`, `src/renderer/src/hooks/useGlobalKeyboardShortcuts.ts`, `src/renderer/src/hooks/useAppMenuActions.ts`, `src/renderer/src/hooks/useMenuAction.ts`, `src/renderer/src/hooks/useAppRuntimes.ts` (extracted from `App.tsx`), `src/renderer/src/components/workspace/dialogs/AppDialogs.tsx` (extracted from `App.tsx`).
- **Duplication check:** Unifies `useGlobalKeyboardShortcuts`, `useAppMenuActions`/`useMenuAction`, `MidiControlRuntime`, `LocalControlService`, and `CueSchedulerService` onto canonical `ProductionCommandId` + typed app-UI actions in `OperatorCommandBus`.
- **Edge cases & failure modes:**
  - Renderer not ready / destroyed window returns `productionFailure({ kind: 'state', code: 'renderer_unavailable', ... })` with bounded timeout instead of faking `accepted_not_wired`.
  - `TitleBar.tsx` unwraps `IpcResponse<boolean>` from `window.api.window.isMaximized()`.
  - `GlobalKeyboardShortcutDeps` preserves backward compatibility for existing keyboard scope tests.
- **Test plan:** Unit tests for `operatorCommandBus`, `commandBridge` + `setProductionStateProvider`, `window:*` IPC handlers, `TitleBar` `IpcResponse` unwrapping, updated `tests/unit/midiControl/service.test.ts`, plus `npm run typecheck`, `npm run lint`, and all affected Jest suites.

## Implementation Review — Iteration 1

- **Reviewer:** Independent `self` subagent (`080b36e2`)
- **Verdict:** `CHANGES_REQUIRED`
- **Findings addressed:**
  1. `CueSchedulerService.fireCue` (`src/main/timecodeCues/cueSchedulerService.ts`) updated to use `executeLocalControlCommandAsync` when no sync test executor is injected.
  2. `useGlobalKeyboardShortcuts.ts` updated so un-clear (`isClear`) also routes through `dispatchOrFallback('live.clear', ...)`.
  3. `src/main/ipc/handlers/operatorBus.ts` updated to validate `payload.result` (`typeof res.ok === 'boolean'`) and fix `wrapHandler` first-arg signature (`patch` instead of `_event, patch`).
  4. Added unit tests in `tests/unit/hooks/useOperatorBusBridge.test.tsx`, `tests/unit/ipc/operatorBusHandlers.test.ts`, and expanded `tests/unit/commands/operatorCommandBus.test.ts`.

## Implementation Review — Iteration 2

- **Reviewer:** Independent fresh `self` subagent (`9b9731d3`)
- **Verdict:** `PASS` across all 7 dimensions (UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency).
- **Verified gates:**
  - `npm run typecheck`: PASS (0 errors).
  - `npm run lint`: PASS (0 errors).
  - Targeted Jest suites (`tests/unit/commands`, `tests/unit/hooks/useOperatorBusBridge.test.tsx`, `tests/unit/ipc/operatorBusHandlers.test.ts`, `tests/unit/ipc/windowHandlers.test.ts`, `tests/unit/localControl`, `tests/unit/midiControl`, `tests/unit/timecodeCues`): 17/17 suites passed, 74/74 tests passed.

## Completion Summary

- Introduced `OperatorCommandBus` (`src/renderer/src/commands/operatorCommandBus.ts`) and `useOperatorBusBridge` (`src/renderer/src/hooks/useOperatorBusBridge.ts`) to unify keyboard (`useGlobalKeyboardShortcuts.ts`), menu (`useAppMenuActions.ts`), Local Control (`localControlService.ts`), MIDI (`midiControlService.ts`), and timecode cues (`cueSchedulerService.ts`).
- Replaced fake `accepted_not_wired` success in `src/main/localControl/commandBridge.ts` with `command_not_wired` / `renderer_unavailable` failures and added `executeLocalControlCommandAsync` + `src/main/localControl/rendererCommandBridge.ts` + `src/main/ipc/handlers/operatorBus.ts`.
- Wired `setRendererWindowProvider` and `setProductionStateProvider` in `src/main/index.ts` combining live `getActiveServiceRunId()` / `nowServiceUs()` with `getSyncedProductionState()`.
- Standardized `window:*` IPC handlers (`src/main/ipc/handlers/window.ts`, `src/shared/ipc/versaiApi.ts`, `src/renderer/src/components/workspace/TitleBar.tsx`) on `wrapHandler` (`IpcResponse<T>`).
- Note on `App.tsx`: `useOperatorBusBridge` was extracted from `App.tsx`; broader `App.tsx` runtime/dialog decomposition is deferred to a dedicated follow-up.
