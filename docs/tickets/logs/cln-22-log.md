# CLN-22 Log — Add Output `Freeze` Control & On-Air Snapshot Hold

## Design Review

- **Status:** Approved (2026-11-22, Reviewer `28751e42-9136-4fcb-ac8e-d75487662980`)
- **Blast Radius:**
  - `src/shared/types.ts` (`KeyboardShortcuts.freeze`)
  - `src/shared/keyboardShortcuts.ts` (`DEFAULT_SHORTCUTS.freeze`, `SHORTCUT_ACTIONS`)
  - `src/shared/productionControl/commands.ts` (`live.freeze`)
  - `src/shared/capabilities/coreBaseline.ts` (`core.live.freeze`)
  - `src/main/localControl/stateProvider.ts` & `src/shared/localControl/companionManifest.ts` (expose `core.live.freeze` / `live.freeze`)
  - `src/renderer/src/stores/outputStore.ts` (`FrozenOutputSnapshot`, `isFrozen`, `frozenSnapshot`, `setFrozen`, `toggleFreeze`, `unfreezeAndGoLive`, `unfreezeReturnToOnAir`, `hasNavigatedAwayFromFrozen`)
  - `src/renderer/src/stores/presentationStore.ts` (`setupAutoAdvance` suppression + `nextSlide`/`prevSlide` guard when frozen)
  - `src/renderer/src/outputs/syncOutputPayloads.ts` & `src/renderer/src/outputs/useOutputPayloadSync.ts` (hold frozen content fields while keeping `isBlackout`/`isLogoOnly`/`isClear`, `livePlayback`, and runtime clocks live)
  - `src/renderer/src/components/workspace/OutputPreview.tsx` (Live monitor frozen snapshot rendering, **FROZEN** badge/ring, and `Unfreeze & Go Live` / `Return to On-Air` actions)
  - `src/renderer/src/components/workspace/WorkspaceFooter.tsx` (`Freeze` toggle button + shortcut guide)
  - `src/renderer/src/App.tsx`, `src/renderer/src/hooks/useGlobalKeyboardShortcuts.ts`, `src/renderer/src/hooks/useOperatorBusBridge.ts`
- **Key Decisions:**
  1. `Freeze` is orthogonal to `OutputMode` (`'live' | 'blackout' | 'logo' | 'clear'`) so `Blackout`, `Logo`, and `Clear` always take precedence over `Freeze` without discarding `frozenSnapshot`, and deactivating an emergency overlay restores the frozen snapshot cleanly.
  2. Freezing at `syncOutputPayloads()` holds `AudienceApp`, `StageApp`, and `StreamApp` on the frozen snapshot while keeping `livePlayback` and stage runtime clocks (`wall_clock`, `service_elapsed`, countdown timer) live so playing video/motion backgrounds never stall or remount.
  3. Toggling `Freeze` ON when nothing is live or while `isClear` is active is a safe no-op. Unfreezing when still on the same slide immediately applies any workspace edits; when navigated away (`hasNavigatedAwayFromFrozen`), `OutputPreview` offers `Unfreeze & Go Live` and `Return to On-Air` (and the `Freeze` toggle button/shortcut defaults safely to `Return to On-Air`).
- **Test Plan:**
  - `tests/unit/stores/outputStore.test.ts` (or new `tests/unit/stores/outputStore.freeze.test.ts`)
  - `tests/unit/stores/presentationStore.test.ts` (auto-advance & live stepping suppression while frozen)
  - `tests/unit/outputs/useOutputPayloadSync.test.tsx` (snapshot hold, blackout/logo override, `livePlayback` passthrough)
  - `tests/unit/components/OutputPreview.test.tsx` (**FROZEN** indicator & unfreeze choice actions)
  - `tests/unit/keyboardShortcuts.test.ts` & `tests/unit/hooks/useGlobalKeyboardShortcuts.test.tsx`

## Implementation Review

### Iteration 1 — `PASS` (2026-11-22)

- **Reviewers:**
  - `a9fb44c6-c7b3-4c66-8a8f-17b2f417d1e5` (7-Dimension Implementation Reviewer): **PASS** across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`).
  - `9af57faa-2815-4ad0-ad4c-bedc17603bf8` (Defect & Live/Output Path Reviewer): **PASS** with 0 blocking defects.
- **Verified Evidence:**
  - Quality gates: `npm run typecheck` (0 errors), `npm run lint` (0 errors; 1 pre-existing warning in `App.tsx:920`), and targeted Jest suites (`freezeOutput.test.ts`, `outputStore.test.ts`, `presentationStore.test.ts`, `useOutputPayloadSync.test.tsx`, `OutputPreview.test.tsx`, `workspaceFooter.test.tsx`, `keyboardShortcuts.test.ts`, `useGlobalKeyboardShortcuts.test.tsx` — 8/8 suites, 75/75 tests passed).

## Completion Summary

1. **Shared Capabilities, Commands, Shortcuts & Events:** Registered `core.live.freeze` in `src/shared/capabilities/coreBaseline.ts`, `live.freeze` in `src/shared/productionControl/commands.ts`, `KeyboardShortcuts.freeze` (`Ctrl+Shift+F`) in `src/shared/types.ts` and `src/shared/keyboardShortcuts.ts`, `'freeze'` in `src/shared/serviceEvents.ts`, and `core.live.freeze` in `src/main/localControl/stateProvider.ts`.
2. **Freeze State & Snapshot Coordinator (`outputStore.ts`, `freezeOutput.ts`):** Added orthogonal `isFrozen`, `frozenSnapshot`, and `setFrozen` to `src/renderer/src/stores/outputStore.ts` (so `Blackout`, `Logo`, and `Clear` always override `Freeze` without discarding the snapshot) and implemented `captureFrozenOutputSnapshot`, `hasNavigatedAwayFromFrozen`, `toggleOutputFreeze`, `unfreezeAndGoLive`, and `unfreezeReturnToOnAir` in `src/renderer/src/outputs/freezeOutput.ts`.
3. **Output Payload Sync & Auto-Advance/Stepping Guards (`syncOutputPayloads.ts`, `useOutputPayloadSync.ts`, `presentationStore.ts`):** Updated `syncOutputPayloads()` to hold Audience, Stage, and Stream on `frozenSnapshot` while keeping emergency mode overlays (`isBlackout`, `isLogoOnly`, `isClear`), `livePlayback`, and runtime clocks live; guarded `setupAutoAdvance()`, `nextSlide()`, and `prevSlide()` in `presentationStore.ts` while `isFrozen` is true.
4. **Workspace UI, Shortcuts & Command Bus (`OutputPreview.tsx`, `WorkspaceFooter.tsx`, `useGlobalKeyboardShortcuts.ts`, `useOperatorBusBridge.ts`, `App.tsx`):** Added the `Freeze`/`Frozen` toggle pill and shortcut reference in `WorkspaceFooter.tsx`, **FROZEN** indicator + ring and `Unfreeze & Go Live` / `Return to On-Air` actions in `OutputPreview.tsx`, and wired `Ctrl+Shift+F` and `live.freeze` through `useGlobalKeyboardShortcuts.ts` and `useOperatorBusBridge.ts`.
5. **Tests Added / Updated:** `tests/unit/outputs/freezeOutput.test.ts`, `tests/unit/stores/presentationStore.test.ts`, `tests/unit/outputs/useOutputPayloadSync.test.tsx`, `tests/unit/components/OutputPreview.test.tsx`, `tests/unit/workspaceFooter.test.tsx`, and `tests/unit/hooks/useGlobalKeyboardShortcuts.test.tsx`.
