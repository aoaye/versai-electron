# CLN-09 — Consolidate output sync, window-ready resync, Stage IPC & NDI audio

## Design Review

- **Blast radius:**
  - `src/renderer/src/outputs/useOutputPayloadSync.ts` & `src/renderer/src/outputs/syncOutputPayloads.ts` (rAF coalescing + live-only slice subscriptions + route-aware Stage IPC)
  - `src/main/stageRuntime/stageRuntimeService.ts` (conditional `publish()` on `clear_expired`; unify `pruneStageRuntime()` on `nowTimerMs()`)
  - `src/main/windowManager.ts`, `src/preload/index.ts`, `src/shared/ipc/versaiApi.ts` (`did-finish-load` `outputs:window-ready` resync signal for Audience/Stage/Stream)
  - `src/renderer/src/components/workspace/OutputManager.tsx`, `OutputConfigModal.tsx`, `OutputsSection.tsx`, `useDisplayHotplug.ts` (persist `updateSettings` *before* `openStageRouteAndSync`; consolidate on route-aware Stage IPC; disable unhandled NDI `'program'` option)
  - `src/main/ndi/ndiOutputService.ts` (track & clear `reconnectTimer`; send 48 kHz silence frames and remove dead `unsubscribePcm`)
- **Edge cases:**
  - Fallback to synchronous `syncOutputPayloads()` when `requestAnimationFrame` is unavailable; guard against post-unmount execution via `disposed`.
  - Emit `outputs:window-ready` on `did-finish-load` for freshly created Audience/Stage/Stream windows.

## Implementation Review

- **Iteration 1 (`CHANGES_REQUIRED`):** Independent reviewer (`bf40a030`) flagged missing `requestAnimationFrame` coalescing and `livePlayback.currentTime` filtering in `useOutputPayloadSync.ts`, remaining legacy Stage IPC branches in `syncOutputPayloads.ts` / `OutputsSection.tsx` / `OutputConfigModal.tsx` / `useDisplayHotplug.ts`, selectable-but-unhandled NDI `'program'` option + dead `unsubscribePcm`, Audience `updateSettings` order in `OutputManager.tsx`, and missing unit tests.
- **Resolution:** Added `requestAnimationFrame` coalescing + `livePlayback.currentTime` filtering in `useOutputPayloadSync.ts`; consolidated Stage IPC on `sendRouteSyncPayload` / `openRouteWindow` / `closeRouteWindow`; disabled `'program'` in `OutputsSection.tsx` and removed dead `unsubscribePcm` from `ndiOutputService.ts`; awaited `updateSettings` before opening Audience in `OutputManager.tsx`; expanded `useOutputPayloadSync.test.tsx` to cover rAF coalescing, preview/`currentTime` filtering, and `onOutputWindowReady`.
- **Iteration 2 (`PASS`):** Independent reviewer (`ab88488b`) returned **PASS** across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`).

## Completion Summary

- Consolidated output payload sync (`useOutputPayloadSync.ts`), window-ready resync (`windowManager.ts`, `preload/index.ts`, `versaiApi.ts`), route-aware Stage IPC (`syncOutputPayloads.ts`, `OutputsSection.tsx`, `OutputConfigModal.tsx`, `OutputManager.tsx`, `useDisplayHotplug.ts`), `stageRuntimeService.ts` `clear_expired` no-op suppression, and `ndiOutputService.ts` `reconnectTimer`/audio cleanup.
- **Quality gates:** `npm run typecheck` (0 errors), `npm run lint` (0 errors), Jest **4/4 suites (37/37 tests** passed: `useOutputPayloadSync.test.tsx`, `ndiOutput.test.ts`, `stageMessages.test.ts`, `settingsSearch.test.ts`).
