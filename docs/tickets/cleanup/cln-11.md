### CLN-11 — Introduce unified `OperatorCommandBus` & wire Local Control

**Epic:** Consolidation & Clean-up (Wave 4)
**Status:** Not started
**Blocked by:** CLN-07
**Blocks:** None

### Background

Keyboard shortcuts (`useGlobalKeyboardShortcuts`), native menu actions (`menu.ts` -> `useAppMenuActions`), MIDI (`MidiControlRuntime`), and Local Control (`commandBridge.ts`) each dispatch operator actions differently. `executeLocalControlCommand` (`commandBridge.ts:124-145`) returns `successFromDomainAction` with `accepted_not_wired` for all non-lighting/non-cue commands, and `setProductionStateProvider` is never wired in `src/main/`. `App.tsx` is a 2,613-line god-component, and `window:*` IPC handlers bypass `wrapHandler`.

### Proposal

- Introduce a unified `OperatorCommandBus` + main-to-renderer bridge used by keyboard, menu, MIDI, and `commandBridge.ts`.
- Wire `setProductionStateProvider` to live Agenda/ServiceRun state.
- Standardize `window:*` IPC handlers on `wrapHandler` (`IpcResponse<T>`) and begin decomposing `App.tsx` runtime hooks/dialogs.

### Acceptance criteria

- [ ] All control surfaces dispatch through `OperatorCommandBus`; `commandBridge.ts` no longer fakes success for unwired commands.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit tests pass.
