# CLN-20 — Unify Service Session & Audio Recording Lifecycle

## Design Review

- **Reviewer:** Independent `self` subagent (`36685834`)
- **Blast Radius:**
  - Renderer Stores & Instrumentation: `src/renderer/src/live/serviceEventInstrumentation.ts`, `src/renderer/src/stores/serviceEventStore.ts`, `src/renderer/src/stores/serviceRecordingStore.ts`, new coordinator `src/renderer/src/live/serviceLifecycle.ts`.
  - App Wiring: `src/renderer/src/App.tsx` (`handleEndService`, `handleDiscardService`).
  - Main Process: `src/main/ipc/handlers/serviceEvents.ts` (extract `stopActiveRecordingForRun` and invoke in both `endRun` and `discardRun`).
  - Tests: `tests/unit/live/serviceLifecycle.test.ts` (new), `tests/unit/live/serviceEventInstrumentation.test.ts`, `tests/unit/live/recordingFallback.test.ts`, `tests/unit/stores/serviceRecordingStore.test.ts`.
- **Duplication Check:**
  - Unified `fallbackNotice` suppression via `suppressFallbackNotice?: boolean` on `startRun` and `ensureServiceRunForLive`.
  - Reused `serviceRecordingStore.stopRecording()` in `endServiceSession` / `discardServiceSession` instead of duplicating teardown.
  - Extracted `stopActiveRecordingForRun(runId)` in `src/main/ipc/handlers/serviceEvents.ts` for both `endRun` and `discardRun`.
- **Interface Proposal:**
  - `src/renderer/src/live/serviceLifecycle.ts` exporting `startServiceSession`, `endServiceSession` (stops recording with bounded timeout before `endRun()`, reconciles via `hydrateStatus()`), and `discardServiceSession` (stops active recording before `discardRun()`), all with re-entrancy guards.
  - `serviceRecordingStore.startRecording(true)` calls `ensureServiceRunForLive({ startSource: 'RECORDING', suppressFallbackNotice: true })` (removing redundant `ensureServiceRunForFallback`), and `stopRecording()` shares `stopInFlightPromise` and leaves `openRun` active.
- **Edge Cases & Failure Modes:**
  - `recording:stop` failure/timeout during `endServiceSession` still proceeds to `endRun()` and reconciles `recordingStore`.
  - `INTERRUPTED` run blocks recording; `RecordingPreflightDialog` decline leaves run/recording untouched.
  - Re-entrancy locks on `stopRecording`, `endServiceSession`, and `discardServiceSession`.
  - Out-of-scope `UI-14` and `UI-20` UI components remain untouched.
- **Test Plan:** Unit tests for `start-with-record`, `start-then-record`, `stop-record-keep-service`, `end-service-stops-record`, `end-service-recording-stop-failure`, `discard-service-stops-record`, re-entrancy, and `INTERRUPTED` run guard; run `npm run typecheck`, `npm run lint`, and targeted Jest suites.

## Implementation Review

- **Reviewer 1 (`d3a40fcf`, 7-Dimension Implementation Reviewer):** **PASS** across all 7 dimensions (UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency).
- **Reviewer 2 (`58fc7c90`, Defect, IPC & Concurrency Reviewer):** **PASS** across all dimensions (including IPC / Security).
- **Quality Gates Verified:**
  - `npm run typecheck` (`typecheck:node` + `typecheck:web`): **PASS** (0 errors).
  - `npm run lint`: **PASS** (0 errors; 1 pre-existing warning in untouched `src/renderer/src/App.tsx:903`).
  - Targeted Jest suites (`serviceLifecycle.test.ts`, `serviceEventInstrumentation.test.ts`, `recordingFallback.test.ts`, `serviceRecordingStore.test.ts`, `serviceEventsHandlers.test.ts`, `recordingHandlers.test.ts`): **PASS** (6/6 suites, 32/32 tests passed).

## Completion Summary

1. **Coordinated Service Session & Recording Lifecycle (`src/renderer/src/live/serviceLifecycle.ts`):**
   - Added `startServiceSession` (starts parent `ServiceRun` and optionally initiates `startRecording(true)`), `endServiceSession` (stops active recording with a bounded 5s timeout before `endRun()`, reconciling via `hydrateStatus()` if needed), and `discardServiceSession` (stops active recording before `discardRun()`), each guarded against re-entrancy.
2. **Unified Fallback Notice Suppression & Coalesced Stop (`serviceEventStore.ts`, `serviceEventInstrumentation.ts`, `serviceRecordingStore.ts`):**
   - Added `suppressFallbackNotice?: boolean` to `startRun` and `ensureServiceRunForLive`.
   - Updated `serviceRecordingStore.startRecording(true)` to call `ensureServiceRunForLive({ startSource: 'RECORDING', suppressFallbackNotice: true })` (removing the redundant `ensureServiceRunForFallback` call), so starting recording without an active service starts the parent run cleanly without a fallback warning.
   - Added `stopInFlightPromise` coalescing in `stopRecording()` while leaving `openRun` active.
3. **Main-Process IPC & App Wiring (`src/main/ipc/handlers/serviceEvents.ts`, `src/renderer/src/App.tsx`):**
   - Extracted `stopActiveRecordingForRun(runId, context)` and wired it into both `serviceEvents:endRun` and `serviceEvents:discardRun`.
   - Wired `handleEndService` -> `endServiceSession()` and `handleDiscardService` -> `discardServiceSession()` in `App.tsx`.
4. **Tests:**
   - Added `tests/unit/live/serviceLifecycle.test.ts` (7 tests covering `start-with-record`, `start-then-record`, `stop-record-keep-service`, `end-service-stops-record`, `end-service-recording-stop-failure`, `discard-service-stops-record`, and concurrent coalescing).
