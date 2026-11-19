### CLN-20 — Unify Service Session & Audio Recording Lifecycle

**Epic:** Consolidation & Clean-up (Wave 6 — Post-UI Audit)
**Status:** Not started
**Blocked by:** None
**Blocks:** UI-14, CLN-21

<!-- Do not create docs/tickets/logs/cln-20-log.md while Status is Not started.
Create it when design review begins and the ticket moves to In progress. -->

## Background

`Start Service` and `Record` currently behave like two conflicting peer features that interfere with each other:

1. Clicking `Record` (currently isolated in the `AI` toolbar tab) starts local audio recording and automatically triggers `ensureServiceRunForLive({ startSource: 'RECORDING' })` in `src/renderer/src/live/serviceEventInstrumentation.ts:44-58`, starting a Service Run underneath and emitting a second stacked banner (`"Service started automatically when recording started"`).
2. Clicking **`End Service`** ends the Service Run **without stopping the active audio recording**, forcing the user to click a separate Stop button to stop recording and dismiss the recording banner.

Product intent: **Service Run (`Start Service`)** is the parent session (tracking agenda adherence, live items, elapsed time, and feeding Service Review & Archive), and **Audio Recording (`Record`)** is a **sub-function of a Service Session** (capturing local audio for archive playback and transcription).

## Proposal

- Establish a clean parent/sub-function lifecycle between `serviceEventStore` (Service Run) and `serviceRecordingStore` (Audio Recording):
  - Starting a service can optionally start audio recording as part of the same action (`startRun` option or coordinated controller).
  - Starting recording when no service is active starts the parent service cleanly as a single coordinated state transition (without emitting a confusing "Service started automatically" fallback warning banner).
  - Ending a service (`End Service`) automatically stops and finalizes any active recording attached to that service run (saving it to the service's archive/review) so recording can never outlive its service run.
  - Stopping recording while a service is active stops only the recording while keeping the Service Run active.

## Implementation plan

1. Trace `serviceEventStore.ts`, `serviceRecordingStore.ts`, `serviceEventInstrumentation.ts`, and `App.tsx` handlers for `onStartService`, `onEndService`, `onDiscardService`, `onOpenRecordingPreflight`, and `onStopRecording`.
2. Coordinate `endService` / `discardService` to stop and finalize (or clean up) active recording before closing the run.
3. Clean up auto-start fallback notice logic when recording is initiated as a sub-function of starting a service.
4. Add unit tests verifying all lifecycle transitions: start-with-record, start-then-record, stop-record-keep-service, and end-service-stops-record.

## References

- `src/renderer/src/live/serviceEventInstrumentation.ts:17-60` — `ensureServiceRunForLive` and `RECORDING` auto-start notice.
- `src/renderer/src/stores/serviceEventStore.ts` — service run lifecycle.
- `src/renderer/src/stores/serviceRecordingStore.ts` — recording lifecycle.

## Acceptance criteria

- [ ] Ending a service while audio recording is active automatically stops and saves the recording; no recording banner or active recorder remains after `End Service`.
- [ ] Stopping audio recording mid-service leaves the Service Run active and does not end the service.
- [ ] Starting recording initiates a coordinated Service Session + Recording without firing a contradictory fallback warning notice.
- [ ] `npm run typecheck`, `npm run lint`, and targeted store/lifecycle unit tests pass.

## Out of scope

- Visual unification of the `Start Service | ▾` split button, single `REC` pill, and removal of the standalone `AI` toolbar tab → `UI-14`.
- Unified Service Start / Auto-Start & Recording Consent confirmation dialog (merging the existing recording consent modal with the pre-start/preflight prompt) → `UI-20`.
