# VRS-234 — Add MIDI control, learn, mapping, and feedback

**Ticket:** VRS-234 | **Epic:** 39 | **Status:** Complete

## Design Review

**Date:** 2026-09-04 | **Tree:** `vrs-234` from `origin/main` at `bf6151e`
**Verdict:** Proceed as scoped. Blockers VRS-175 / VRS-187 / VRS-230 are Complete.

### Blast radius

| Area                                | Change                                                                             |
| ----------------------------------- | ---------------------------------------------------------------------------------- |
| **New** `src/shared/midiControl/**` | Parse, demux MTC reject, match, CC conditioning, feedback stamp, migrate, settings |
| **New** `src/main/midiControl/**`   | Atomic profile store, service, capability-gated IPC                                |
| Capability catalogue                | `integration.midi` for mapping administration                                      |
| Settings → Local Control            | MIDI panel: enable, learn confirm, bindings, unbound visibility                    |
| Preload / VersaiAPI                 | `midiControl:*` channels                                                           |
| Tests                               | Unit suites for parse/match/CC/stamp/migrate/capability/MTC exclusion              |

**Must not touch:** MTC decode semantics (VRS-175), OSC, sequencing, Live store mutation beyond command bridge, Companion module.

### Decisions

1. **Transport MVP:** MIDI realtime Start/Continue/Stop (`0xFA`/`0xFB`/`0xFC`) only — no MMC SysEx.
2. **Demux:** shared `isMtcOrTimeCodeMessage()` rejects `0xF1` and MTC full-frame SysEx before learn/match; MTC stays on Audio path.
3. **Device identity:** opaque `bindingId` + name/manufacturer hints + `lastPortId`; never name-only auto-bind; missing → `unbound`.
4. **Learn:** capture preview then explicit confirm IPC before profile write.
5. **Execute** only via VRS-230 (`source: 'midi'`) + existing command bridge.
6. **Feedback:** stamp outbound; suppress echo within window; clear stamps on reconnect.
7. **Capability:** `integration.midi` gates admin; profiles survive downgrade on disk unchanged.
8. Web MIDI I/O remains renderer-owned (like MTC); main owns persistence + dispatch gate.

### Edge cases

MTC never maps; CC flood debounce/hysteresis; loopback echo; device loss unbound; ambiguous duplicate names; entitlement deny admin; removed command migration.

### Test plan

Unit-first shared + main; learn/confirm without hardware via injected capture; virtual loopback stamp test.

## Implementation Review — Iteration 1

**Date:** 2026-09-04  
**Reviewers:** bugbot, security-review, independent generalPurpose  
**Overall:** CHANGES_REQUIRED

### Findings addressed

1. MIDI ingest was Settings-only → app-lifetime `MidiControlRuntime` + `useMidiControl()` in `App.tsx`.
2. Name-only auto-bind → `resolveDeviceBindings` only binds on exact `lastPortId`; unique name stays unbound; explicit `attachDevice` IPC for reconnect.
3. Port-derived `bindingId` → stable UUID learn binding; dispatch resolves via `lastPortId`.
4. `onmidimessage` overwrite broke MTC → EventTarget `addEventListener('midimessage')` only.
5. Feedback used input port id → output resolved by name/manufacturer hints on outputs.
6. Added echo + reconnect unbound tests (`service.test.ts`).

Security review: no medium+ issues. Re-run implementation review after fixes.

## Implementation Review — Iteration 2

**Date:** 2026-09-04  
**Overall:** CHANGES_REQUIRED (feedback UI / onstatechange / port picker)

### Fixes applied

1. Learn UI configures optional `feedbackEventId` + explicit `feedbackOutputPortId` + CC.
2. Feedback send uses configured output port id (not input name matching).
3. MIDIAccess `statechange` via `addEventListener` in MIDI runtime and MTC provider.
4. `syncAndAttach` re-entrancy guard.
5. Reconnect attach uses discovered input port Select.
6. Service test asserts `feedbackOut` emission + echo suppress.

Re-run review for PASS.

## Implementation Review — Iteration 3

**Date:** 2026-09-04  
**Overall:** PASS (all seven dimensions)

- Learn feedback limited to boolean `feedback.automation_available` with required output port.
- Removed unused name-based output lookup.
- Quality gates: typecheck/lint/test green (2484 tests).
- Residual YAGNI: CC learn `edge: 'any'` may double-fire momentary buttons.

## Walkthrough (pre-merge)

Implemented MIDI control beside VRS-175 MTC: shared parse/match/stamp/migrate, main profile store + capability-gated admin IPC, app-lifetime renderer runtime using EventTarget listeners, Settings learn/confirm/attach/feedback UI, dispatch via VRS-230 (`source: 'midi'`).

## Completion Summary

**Merged:** PR #200 → `main` (`1e995ff`)

Shipped MIDI control for Epic 39:

- Shared `src/shared/midiControl/**` (parse with hard MTC reject, filters, CC debounce/hysteresis, feedback stamps, migrate, device match by `lastPortId` only).
- Main `MidiControlService` + atomic `userData/midi-control/profile.json`; admin IPC gated by `integration.midi`.
- App-lifetime `MidiControlRuntime` / `useMidiControl` (coexists with MTC via `addEventListener`); Settings panel for enable/learn/confirm/attach/boolean feedback.
- Dispatch through `executeLocalControlCommand` with `source: 'midi'` (stub `accepted_not_wired` until live wiring).
- 16 unit tests; full suite green; implementation review PASS after three iterations (Settings-only ingest, silent name bind, and feedback fidelity were fixed).

**Issues:** Initial Settings-scoped MIDI broke live use and MTC handlers; fixed with app-lifetime runtime and EventTarget listeners. Name-only auto-bind removed; reconnect requires explicit attach.
