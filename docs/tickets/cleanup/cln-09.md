### CLN-09 — Consolidate output sync, window-ready resync, Stage IPC & NDI audio

**Epic:** Consolidation & Clean-up (Wave 3)
**Status:** Complete
**Blocked by:** CLN-08
**Blocks:** None

### Background

1. `useOutputPayloadSync.ts` subscribes `syncOutputPayloads` to all 6 stores without selectors or coalescing (recomputing & broadcasting on every `playback.currentTime` tick and 1 Hz `stageRuntime` poll).
2. Newly opened Audience/Stream windows miss initial payload sync (`windowManager.ts`, `ndiOutputService.ts:162-163`).
3. Legacy `stage:open`/`sync-payload` and route-aware `stage:openRoute`/`sync-route-payload` coexist and race with `updateSettings`.
4. `ndiOutputService.ts:382-386` wires `'program'` audio to the 16 kHz operator VAD mic and leaks `reconnectTimer` on `stop()`; `OutputsSection.tsx:284-377` has duplicate display routing UI.

### Proposal

- Coalesce `syncOutputPayloads` to `requestAnimationFrame` with live-only store selectors; only publish `stageRuntime:changed` on `clear_expired` when a message actually expired.
- Resync payloads on output window `did-finish-load`.
- Consolidate on route-aware Stage IPC; fix NDI `reconnectTimer` cleanup and `'program'` audio handling; note: `OutputsSection.tsx` already has a single `outputs-displays` Display Routing row on `main` (tested by `settingsSearch.test.ts`).

### Acceptance criteria

- [ ] Opening any output window immediately receives current live state.
- [ ] Idle `playback.currentTime` ticks and `clear_expired` no-ops do not trigger full output IPC broadcasts.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit tests pass.
