# AI-17 Implementation Log

## Design Review

### 1. Blast Radius
- `src/shared/workspacePanels.ts`: Add `'diagnostics'` to `WORKSPACE_PANEL_IDS` and `WORKSPACE_PANEL_DEFINITIONS` (optional singleton panel, not in `LAYOUT_REQUIRED_PANEL_IDS`, hidden by default).
- `src/renderer/src/components/workspace/DiagnosticsWorkspacePanel.tsx` (new): Unified Dockview workspace panel hosting all three diagnostic domains (`Live Audio & Suggestions`, `Lyric Tracking`, `Timecode`) with independent collapsible/minimizable sections and one-click Enable actions when a feed is currently off.
- `src/renderer/src/components/workspace/LiveTranscriptPanel.tsx`: Remove inline `<LiveDiagnosticsPanel embedded />` and its import.
- `src/renderer/src/components/workspace/OutputPreviewColumn.tsx`: Remove inline `<LyricTrackingDiagnosticsPanel />` and `<TimeCodeDiagnosticsPanel />` and their imports (retain `useLiveDiagnosticsFeed` so live telemetry continues populating the store while Diagnostics is closed).
- `src/renderer/src/components/workspace/WorkspaceMenu.tsx`: Handle `'diagnostics'` in `focusShortcutForPanel`.
- `src/renderer/src/App.tsx`: Register `'diagnostics'` panel in Dockview panel map (`<DiagnosticsWorkspacePanel />`) and auto-reveal `'diagnostics'` when any diagnostic setting transitions from `false` → `true`.
- Tests: `tests/unit/workspacePanels.test.ts`, `tests/unit/components/LiveTranscriptPanel.test.tsx`, `tests/unit/components/OutputPreviewColumn.test.tsx`, `tests/unit/workspace/diagnosticsWorkspacePanel.test.tsx` (new).

### 2. Duplication Check
- Reuses existing `LiveDiagnosticsPanel`, `LyricTrackingDiagnosticsPanel`, and `TimeCodeDiagnosticsPanel` components directly inside `DiagnosticsWorkspacePanel` rather than duplicating diagnostic telemetry rendering or IPC polling.
- Reuses the existing Dockview singleton panel registry (`WORKSPACE_PANEL_IDS`, `WorkspaceMenu`, `dockviewControllerRef.current?.focusOrReveal('diagnostics')`) matching `'service-review'` and `'archive'`.

### 3. Interface Proposal
- `WorkspacePanelId`: union extended with `'diagnostics'`.
- `DiagnosticsWorkspacePanel`: `React.FC` component with three collapsible sections (`live`, `lyric`, `timecode`), each independently expandable/minimizable (`aria-expanded`), defaulting to collapsed so operators only expand what they need.

### 4. Edge Cases & Failure Modes
- Opening `Diagnostics` from the Workspace menu while all three diagnostic toggles are off must show a clear, actionable state per section (with one-click Enable) rather than a blank panel.
- Toggling a diagnostic setting `false -> true` in Settings auto-reveals `'diagnostics'` without firing on initial mount when a setting was already persisted as `true`.
- Standalone unit tests for `LiveDiagnosticsPanel`, `LyricTrackingDiagnosticsPanel`, and `TimeCodeDiagnosticsPanel` continue to pass unmodified.

### 5. Test Plan
- `tests/unit/workspacePanels.test.ts`: Verify `WORKSPACE_PANEL_IDS` has 9 entries including `'diagnostics'` and `'diagnostics'` is not in `LAYOUT_REQUIRED_PANEL_IDS`.
- `tests/unit/components/LiveTranscriptPanel.test.tsx` & `tests/unit/components/OutputPreviewColumn.test.tsx`: Verify neither panel renders inline diagnostics even when all diagnostic settings are enabled.
- `tests/unit/workspace/diagnosticsWorkspacePanel.test.tsx`: Verify all three sections render, independent expand/minimize toggles work, disabled sections offer quick enable, and enabled sections mount `LiveDiagnosticsPanel`, `LyricTrackingDiagnosticsPanel`, and `TimeCodeDiagnosticsPanel`.

## Implementation Review — Iteration 1

- **Reviewer:** Fresh independent `self` subagent (`8eca9790-f4ac-4df3-a0a5-d3a8148b39e4`)
- **Overall Verdict:** `CHANGES_REQUIRED`
- **Key Findings & Fixes Applied:**
  1. `tests/unit/workspacePanelActions.test.ts` expected the 8-item workspace menu list; updated to expect 9 items including `'Diagnostics'` and added `focusOrRevealWorkspacePanel` / `revealPositionForPanel` assertions for `'diagnostics'`.
  2. `tests/unit/dockviewWorkspace.test.tsx` omitted `'diagnostics'` from `Record<WorkspacePanelId, React.ReactNode>` `panels` fixtures; updated all three fixtures.
  3. `useLiveDiagnosticsFeed` + `useStabilizedTranscript` lived in `OutputPreviewColumn.tsx` (re-rendering Output Preview on transcript ticks and cutting off live diagnostics when Output Preview is hidden); extracted `LiveDiagnosticsFeedBridge` in `src/renderer/src/hooks/useLiveDiagnosticsFeed.ts` and mounted it conditionally at root in `src/renderer/src/App.tsx` only when `liveDiagnosticsEnabled && audioCaptureEnabled`.
  4. `diagnostics` panel used `defaultRegion: 'right'`, pushing combined column `minWidthPx` (`1060px`) over `MAIN_WINDOW_MIN_WIDTH` (`1024px`); changed `defaultRegion` to `'center'` (matching `'service-review'` and `'archive'`) and added `'diagnostics'` to `groupBlocksCollapse` and `revealPositionForPanel` in `src/renderer/src/workspace/workspacePanelActions.ts`.
  5. Updated stale Settings copy in `src/renderer/src/components/settings/sections/AudioSection.tsx` (`"inside the Diagnostics workspace panel (Workspace → Diagnostics)"`), deferred `focusOrReveal('diagnostics')` until after `SettingsHub` closes (`pendingRevealDiagnosticsRef`), extracted `DisabledDiagnosticNotice` in `DiagnosticsWorkspacePanel.tsx`, and added `embedded` mode on `LiveDiagnosticsPanel`, `LyricTrackingDiagnosticsPanel`, and `TimeCodeDiagnosticsPanel` (collapsing subsections by default when embedded and removing duplicate headers/borders).

## Implementation Review — Iteration 2

- **Reviewer:** Fresh independent `self` subagent (`351e7859-8ff7-4e35-94a5-ef63f3557a03`)
- **Overall Verdict:** `CHANGES_REQUIRED` (Correctness/Performance/Testing/Architecture/Consistency `PASS`; UX/Edge cases `CHANGES_REQUIRED`)
- **Findings & Fixes Applied:**
  1. Expanded section cards clipped inside `DiagnosticsWorkspacePanel` (`flex-col overflow-y-auto` without `shrink-0` on flex children with `overflow-hidden`); added `shrink-0` to the header row and section card wrappers in `src/renderer/src/components/workspace/DiagnosticsWorkspacePanel.tsx` and asserted `shrink-0` in `tests/unit/workspace/diagnosticsWorkspacePanel.test.tsx`.
  2. Toggling a diagnostic ON then back OFF inside `SettingsHub` before closing Settings left `pendingRevealDiagnosticsRef.current = true`; cleared `pendingRevealDiagnosticsRef.current = false` when all three diagnostic flags are `false` in `src/renderer/src/App.tsx`.
  3. Updated stale `embedded` prop JSDoc in `src/renderer/src/components/suggestions/LiveDiagnosticsPanel.tsx`.

## Implementation Review — Iteration 3

- **Reviewer:** Fresh independent `self` subagent (`b8faa273-c0e1-4455-b5f6-e0dc5f86460a`)
- **Overall Verdict:** `PASS` across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`)
- **Verification Evidence:**
  - `npm run typecheck` passed (0 errors).
  - `npm run lint` passed (0 errors; 1 pre-existing unrelated warning at `src/renderer/src/App.tsx:997`).
  - Targeted Jest suites (`15/15` suites, `90/90` tests passed with `--no-coverage --runInBand`): `workspacePanels.test.ts`, `workspacePanelsMenu.test.tsx`, `workspacePanelActions.test.ts`, `dockviewWorkspace.test.tsx`, `versaiDockviewTab.test.tsx`, `workspaceMenu.test.tsx`, `LiveTranscriptPanel.test.tsx`, `OutputPreviewColumn.test.tsx`, `diagnosticsWorkspacePanel.test.tsx`, `liveDiagnosticsPanel.test.tsx`, `lyricTrackingDiagnosticsPanel.test.tsx`, `liveSuggestionLifecycle.test.tsx`, `serviceReviewSmoke.test.ts`, `AudioSection.test.tsx`, `useLiveDiagnosticsFeed.test.tsx`.

## Completion Summary

- **Consolidated Dockview Panel (`src/shared/workspacePanels.ts`, `src/renderer/src/workspace/workspacePanelActions.ts`, `src/renderer/src/components/workspace/WorkspaceMenu.tsx`, `src/renderer/src/components/workspace/DiagnosticsWorkspacePanel.tsx`):**
  - Registered optional singleton `'diagnostics'` (`Workspace → Diagnostics`, hidden by default, docking `'within'` `'editor-viewer'` in `'center'` to stay within `1024px` minimum width and blocking center-stack collapse).
  - Built `DiagnosticsWorkspacePanel` grouping **Live Audio & Suggestions**, **Lyric Tracking**, and **Timecode** under independent collapsible sections (all collapsed by default, `shrink-0` wrappers for scrolling, `Off`/`Standby`/`Active` badges, and `DisabledDiagnosticNotice` with one-click `Enable`).
- **Removed Inline Diagnostics & Decoupled Feed Ingestion (`LiveTranscriptPanel.tsx`, `OutputPreviewColumn.tsx`, `useLiveDiagnosticsFeed.ts`, `App.tsx`, `AudioSection.tsx`):**
  - Removed `<LiveDiagnosticsPanel embedded />` from `LiveTranscriptPanel.tsx` and `<LyricTrackingDiagnosticsPanel />` / `<TimeCodeDiagnosticsPanel />` from `OutputPreviewColumn.tsx`.
  - Added `embedded` presentation mode across `LiveDiagnosticsPanel`, `LyricTrackingDiagnosticsPanel`, and `TimeCodeDiagnosticsPanel` (defaulting subsections to collapsed when embedded and removing duplicate outer headers/borders).
  - Extracted `LiveDiagnosticsFeedBridge` in `useLiveDiagnosticsFeed.ts` and mounted it conditionally at root in `App.tsx` only when `liveDiagnosticsEnabled && audioCaptureEnabled`, removing transcript-tick re-renders from `OutputPreviewColumn`.
  - Updated `AudioSection.tsx` copy and deferred `focusOrReveal('diagnostics')` until `SettingsHub` closes (`pendingRevealDiagnosticsRef`, cleared if all three diagnostics are turned back off before closing).
- **Deviations from Initial Design Plan:**
  - Moved `diagnostics` default region from `'right'` to `'center'` (matching `'service-review'` / `'archive'`) and moved `useLiveDiagnosticsFeed` out of `OutputPreviewColumn` after Iteration 1 review caught `1024px` min-width crowding and hidden-Preview telemetry cutoff.
