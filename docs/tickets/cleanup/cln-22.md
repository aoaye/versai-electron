### CLN-22 — Add Output `Freeze` Control & On-Air Snapshot Hold

**Epic:** Consolidation & Clean-up (Wave 6 — Post-UI Audit)
**Status:** Not started
**Blocked by:** None
**Blocks:** CLN-23

<!-- Do not create docs/tickets/logs/cln-22-log.md while Status is Not started.
Create it when design review begins and the ticket moves to In progress. -->

## Background

The live output toolbar currently supports `Clear`, `Blackout`, and `Logo`, but has no **`Freeze`** control. When an operator needs to fix a typo on a live slide, browse ahead to another song/scripture, or stage changes without a separate Preview step (especially in single-monitor `Direct Live` setups), there is no way to hold the Audience/Stage/Stream displays on the current on-air snapshot while editing or navigating in the workspace.

## Proposal

- Add an output **`Freeze`** state and toolbar toggle (alongside `Clear`, `Blackout`, and `Logo`) plus a configurable global keyboard shortcut.
- When `Freeze` is active:
  - Hold Audience, Stage, and Stream outputs on a frozen snapshot of the current on-air slide/text/state (while allowing any active playing video or motion background to continue playing smoothly rather than stalling).
  - Suppress slide auto-advance timers and automated live-display updates (e.g., live lyric/scripture automation) so background automation cannot override a manual Freeze.
  - Ensure `Blackout` and `Logo` always take precedence over `Freeze` in emergency output overrides.
  - Display a clear visual **FROZEN** indicator on the Live monitor (identifying what is currently on air).
- When unfreezing:
  - If the operator remained on the same slide (e.g., edited a typo), unfreezing immediately pushes the updated slide live.
  - If the operator navigated to a different slide/item while frozen, provide explicit **`Unfreeze & Go Live`** (push current selection to Audience) and **`Return to On-Air`** (unfreeze back to the original frozen item without flashing browsed items) actions.

## Implementation plan

1. Add `isFrozen` and frozen snapshot state/actions (`toggleFreeze`, `unfreezeAndGoLive`, `unfreezeReturnToOnAir`) to `outputStore.ts` / `presentationStore.ts` and output payload sync (`useOutputPayloadSync.ts`).
2. Suppress auto-advance (`presentationStore.ts`) and live automation pushes while `isFrozen` is true; ensure `Blackout` / `Logo` override `Freeze`.
3. Add the `Freeze` button, keyboard shortcut, visual frozen indicator, and unfreeze choice banner to `OutputPreview.tsx` / `useGlobalKeyboardShortcuts.ts`.
4. Add unit/component tests covering freeze snapshot hold, `Blackout`/`Logo` precedence, auto-advance suppression, and both unfreeze paths.

## References

- `src/renderer/src/stores/outputStore.ts` — `isClear`, `isBlackout`, `isLogoOnly` output state.
- `src/renderer/src/outputs/useOutputPayloadSync.ts` — IPC output payload synchronization.
- `src/renderer/src/components/workspace/OutputPreview.tsx` — Live output controls.
- `src/renderer/src/hooks/useGlobalKeyboardShortcuts.ts` — global live output shortcuts.

## Acceptance criteria

- [ ] Activating `Freeze` holds Audience, Stage, and Stream outputs on the current on-air snapshot while allowing the operator to browse or edit in the workspace without affecting live output.
- [ ] `Blackout` and `Logo` still take effect immediately even while `Freeze` is active.
- [ ] Auto-advance and live automation do not overwrite a frozen output.
- [ ] Unfreezing supports both applying edits/current selection (`Unfreeze & Go Live`) and returning safely to the original on-air item (`Return to On-Air`) when browsed elsewhere.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit/component tests pass.

## Out of scope

- Single-monitor `Direct Live` workspace mode and single-click-to-Live interaction → `CLN-23`.
