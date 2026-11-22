# CLN-23 Log — Add `Direct Live` Mode (Single Monitor & Single-Click Live)

## Design Review

- **Status:** Approved (2026-11-22, Reviewer `7f9a4b2c-5132-4184-b27b-e14868c08401`)
- **Blast Radius:**
  - `src/shared/types.ts` (`PresentationMode`, `AppSettings.presentationMode`)
  - `src/renderer/src/stores/settingsStore.ts` (`presentationMode` default `'preview-live'`, hydrated & persisted)
  - `src/renderer/src/components/settings/sections/GeneralSection.tsx` (`presentation-mode` `SegmentedControl`) & `src/renderer/src/components/settings/settingsSearch.ts`
  - `src/renderer/src/components/workspace/outputMonitorLayout.ts` (`singleMonitor?: boolean`)
  - `src/renderer/src/components/workspace/OutputPreview.tsx` (Output header quick-toggle pill, single Live monitor in `direct-live`, Staging preview when `isFrozen` with `Unfreeze & Go Live` / `Return to On-Air`)
  - `src/renderer/src/components/workspace/SlideEditor.tsx` & `src/renderer/src/components/workspace/ScriptureViewer.tsx` (single-click-to-Live when `presentationMode === 'direct-live' && !isFrozen`)
- **Key Decisions:**
  1. Reuse `usePresentLive` / `onDoubleClickSlide` / `takeScriptureLive` for single-click-to-Live in `direct-live` mode rather than duplicating live-take logic.
  2. When `isFrozen` is `true` in `direct-live` mode, single-clicking a slide or verse updates only workspace Preview/Staging selection (`activeSlideId`) and never pushes Live, while the single monitor in `OutputPreview` switches to **Staging (Audience Frozen)** mode previewing the workspace selection alongside `Unfreeze & Go Live` and `Return to On-Air`.
  3. Switching `presentationMode` updates only `settingsStore` and never clears, blanks, or alters active Live or Frozen output state.
  4. Sidebar Agenda/Library single-click (`handleSelectService`) remains non-destructive (opens item into viewer without auto-taking Slide 1 Live).
- **Test Plan:**
  - `tests/unit/components/outputMonitorLayout.test.ts` (`singleMonitor: true` layout calculations)
  - `tests/unit/settingsSearch.test.ts` (`presentation-mode` search entry)
  - `tests/unit/components/OutputPreview.test.tsx` (`direct-live` single monitor, `direct-live + isFrozen` staging monitor, quick-toggle pill)
  - `tests/unit/components/SlideEditor.navigation.test.tsx` & `tests/unit/components/ScriptureViewer.navigation.test.tsx` (single-click Live when `!isFrozen`, preview-only when `isFrozen`)
  - `tests/unit/components/GeneralSection.test.tsx` / `OutputsAndGeneralSection.test.tsx`

## Implementation Review

### Iteration 1 — `PASS` (2026-11-22)

- **Reviewers:**
  - `8c1b0e7f-446d-46a2-924e-f73fac14c28e` (7-Dimension Implementation Reviewer): **PASS** across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`).
  - `6d89e1c8-143e-4b0b-9e2f-0f378ed60e92` (Defect & Live-Path Reviewer): **PASS** with 0 blocking defects.
- **Verified Evidence:**
  - Quality gates: `npm run typecheck` (0 errors), `npm run lint` (0 errors; 1 pre-existing warning in `App.tsx:920`), and targeted Jest suites (`outputMonitorLayout.test.ts`, `settingsSearch.test.ts`, `OutputsAndGeneralSection.test.tsx`, `OutputPreview.test.tsx`, `SlideEditor.navigation.test.tsx`, `ScriptureViewer.navigation.test.tsx`, `freezeOutput.test.ts` — 7/7 suites, 42/42 tests passed).

## Completion Summary

1. **Persisted Presentation Mode Setting:** Added `PresentationMode` (`'preview-live' | 'direct-live'`) to `src/shared/types.ts`, hydrated/persisted `presentationMode` in `src/renderer/src/stores/settingsStore.ts` (default `'preview-live'`), added the `Presentation Mode` `SegmentedControl` to `src/renderer/src/components/settings/sections/GeneralSection.tsx`, and indexed `presentation-mode` in `src/renderer/src/components/settings/settingsSearch.ts`.
2. **Single-Monitor Output Panel & Quick-Toggle (`OutputPreview.tsx`, `outputMonitorLayout.ts`):** Added `singleMonitor?: boolean` to `computeOutputMonitorLayout` in `outputMonitorLayout.ts`, added a quick-toggle `SegmentedControl` in the `OutputPreview.tsx` header (switching modes without interrupting Live or Frozen state), collapsed `Preview` + `Go Live` in `direct-live` mode, and switched the single monitor to **Staging (Audience Frozen)** mode when `isFrozen` is active alongside `Unfreeze & Go Live` and `Return to On-Air`.
3. **Single-Click-to-Live (`SlideEditor.tsx`, `ScriptureViewer.tsx`):** Updated slide and verse single-click handlers to take clicked slides/verses Live immediately when `presentationMode === 'direct-live' && !isFrozen`, while staying preview-only when `isFrozen` is true and keeping sidebar Agenda/Library single-click (`handleSelectService`) non-destructive.
4. **Tests Added / Updated:** `tests/unit/components/outputMonitorLayout.test.ts`, `tests/unit/settingsSearch.test.ts`, `tests/unit/components/OutputsAndGeneralSection.test.tsx`, `tests/unit/components/OutputPreview.test.tsx`, `tests/unit/components/SlideEditor.navigation.test.tsx`, and `tests/unit/components/ScriptureViewer.navigation.test.tsx`.
