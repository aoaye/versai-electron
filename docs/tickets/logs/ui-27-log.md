# UI-27 Log — Polish Media Browser Chrome, Settings Layout & Copy, and Freeze Output Indicators

## Design Review

Reviewed by subagent `4ad4a341` (2026-12-03) before implementation.

### Blast Radius
- **Modified components:**
  - `src/renderer/src/components/workspace/MediaBrowser.tsx` — Merge `Root` shortcut (`navigateToFolder(null, 'Root')` + optional `navigateUp` when nested), `New Folder`, `Import File`, `Missing (N)`, and `Audio Channels` onto the right side of the category tab bar, leaving `QuickAccessStrip` as the second bar.
  - `src/renderer/src/components/ui/InfoTooltip.tsx` — Support `side="left"` (plus existing `top`/`bottom`/`right`) so right-rail `(i)` tooltips do not clip past the right edge of `SettingsHub`.
  - `src/renderer/src/components/settings/sections/SettingsSectionChrome.tsx` — Add `SettingsGroup` wrapper, widen `SettingsSectionChrome` group gap to `gap-lg`, and right-rail-align `<InfoTooltip>` in `SettingsFieldLabel` (default `align="right"`, `align="inline"` for inline badge rows) and `SettingsToggleRow`.
  - `src/renderer/src/components/settings/sections/GeneralSection.tsx` — Group rows with `SettingsGroup`, hide `deterministic-parser` on **Local AI Assistant** (show `Off` when inactive), and rewrite `System Performance Mode` tooltip without `Dual-Pass ASR` jargon.
  - `src/renderer/src/components/settings/sections/MediaSection.tsx` & sibling Settings sections (`AccountSection.tsx`, `AppearanceSection.tsx`, `OutputsSection.tsx`, `AudioSection.tsx`, `LocalControlSection.tsx`, `ShortcutsSection.tsx`, `BackupSection.tsx`, `DiagnosticsSection.tsx`, `AboutSection.tsx`) — Group related rows via `SettingsGroup`, balance inline descriptions vs. concise plain-language `(i)` tooltips, and remove ML/internal jargon.
  - `src/renderer/src/components/workspace/OutputPreview.tsx` — Remove `data-testid="live-frozen-badge"` and the `Frozen` corner overlay on the Live preview while keeping `liveRingClass` (`border-sky-400/60`), `liveDotClass` (`bg-sky-400`), `live-staging-badge`, and `frozen-unfreeze-actions`.
- **Impacted tests:**
  - `tests/unit/components/OutputPreview.test.tsx` (update `CLN-22`/`CLN-23` freeze assertions), `tests/unit/components/MediaBrowser.test.tsx`, `tests/unit/components/OutputsAndGeneralSection.test.tsx`, plus verification of `AudioSection.test.tsx`, `LocalControlAndShortcutsSection.test.tsx`, `MediaSection.scriptureBrowse.test.tsx`, `AppearanceSection.test.tsx`.

### Duplication & Primitive Reuse
- Reuse `PANE_DENSITY_CLASS.labelVisible` (`paneDensity.ts`) and `QuickAccessStrip` in `MediaBrowser.tsx`.
- Extend shared `SettingsSectionChrome.tsx` (`SettingsGroup`, `SettingsFieldLabel`, `SettingsToggleRow`) and `InfoTooltip.tsx` rather than per-section wrappers.

### Edge Cases & Decisions
- In narrow `MediaBrowser` sidebars (`<= 300px`), use `PANE_DENSITY_CLASS.labelVisible` on action button text with `min-w-0 flex-1 overflow-x-auto` on category tabs and `shrink-0` on actions.
- Pass `visible={...}` to `SettingsGroup` (plus `empty:hidden`) so Settings search (`matchingIds !== null`) never leaves dangling group wrappers when all child rows are filtered out.
- Use `side="left"` on right-rail `(i)` tooltips to avoid right-edge clipping inside `SettingsHub`.
- Keep `live-staging-badge` (`Audience Frozen`) in Direct Live Staging mode while removing `live-frozen-badge` and the `Frozen` corner badge.

## Implementation Review

### Iteration 1 (`9742c6ac`, `01ced457`) — `CHANGES_REQUIRED`
- **Findings:**
  - `SettingsGroup` was missing from `OutputsSection.tsx`, `AudioSection.tsx`, `LocalControlSection.tsx`, and `AccountSection.tsx`; `GeneralSection.tsx` grouped `Preferred Startup Behavior` with `Presentation Mode`; `gap-lg` vs `gap-md` was only a 4px delta.
  - `AccountSection.tsx` right-edge `InfoTooltip` lacked `side="left"`; `SettingsFieldLabel` `align="inline"` defaulted to `side="top"` (risking left-edge clipping); `LightingControlPanel.tsx`, `MidiControlPanel.tsx`, and `AutomationWorkspacePanel.tsx` had mixed `align="inline"` vs `align="right"` rows.
  - Residual jargon in `AudioSection.tsx`, `GeneralSection.tsx` (`VAD tuning`), `OutputsSection.tsx`, and `AccountSection.tsx`; redundant tooltip on `Custom Service Templates`.
  - `MediaBrowser.tsx` Bar 1 lacked `aria-label`/`title` on icon-only tabs, overflowed at `301px–480px`, and removed visible subfolder path feedback.
  - `OutputPreview.tsx` Direct Live staging corner tag still showed `LIVE`.
  - Test mocks in `MediaBrowser.test.tsx` (`items`/`folderBreadcrumb` instead of `mediaList`/`breadcrumbs`) and `OutputsAndGeneralSection.test.tsx` (model entry shape) needed alignment with real stores/types.
- **Fixes applied:** Widened `SettingsSectionChrome` inter-group gap to `gap-xl` (`20px`) vs `gap-md` (`12px`), defaulted `align="inline"` tooltip side to `right`, added `SettingsGroup` across all multi-group sections, split `startup` in `GeneralSection.tsx`, cleaned up all remaining jargon, added `aria-label`/`title`/`flex-wrap`/`media-current-folder` in `MediaBrowser.tsx`, updated Direct Live corner tag to `STAGING`, and added `SettingsSectionChrome.test.tsx`.

### Iteration 2 (`b920be63`, `a2a99f74`) — `CHANGES_REQUIRED`
- **Findings:**
  - `OutputsSection.tsx` and `LocalControlSection.tsx` `SettingsGroup` `visible` guards omitted `display-templates` and `local-control-pairing` during Settings search.
  - Clicking `Disable` on Local AI Assistant toasted `"Activated deterministic-parser"`.
  - `MediaBrowser.tsx` `flex-1 min-w-0` starved category tabs at narrow widths; `Root` kept `cursor-pointer` when disabled.
  - `AutomationWorkspacePanel.tsx` right-column KPI cards needed `tooltipSide="left"`; `AudioSection.tsx` standard rows needed splitting into 3 groups; `GeneralSection.tsx`, `AudioSection.tsx`, `MidiControlPanel.tsx`, and `LightingControlPanel.tsx` still had mixed `(i)` alignment.
- **Fixes applied:** Fixed `Local AI Assistant` `Disable` toast (`"Local AI Assistant disabled."`), split `AudioSection.tsx` standard controls into 3 groups, added `min-w-[160px]` and `disabled:cursor-default` in `MediaBrowser.tsx`, added `tooltipSide="left"` on right-column cards in `AutomationWorkspacePanel.tsx`, replaced raw capability keys in `OutputsSection.tsx` fallbacks, and added search-isolation regression tests.

### Iteration 3 (`9d4ccc1b`, `27058e08`) & Iteration 4 (`2ba393f6`, `0c8607fe`) — `CHANGES_REQUIRED`
- **Findings:**
  - `AudioSection.tsx` Group 2 `visible` prop listed stale `retrieval-model` instead of `live-retrieval-quality`, hiding `Scripture search quality` on search.
  - Button-paired and badge-paired rows in `LocalControlSection.tsx`, `MidiControlPanel.tsx`, `LightingControlPanel.tsx`, `TimecodeCuesPanel.tsx`, `AutomationWorkspacePanel.tsx`, and `ShortcutsSection.tsx` still placed `(i)` inline on the left instead of right-rail aligned beside controls.
  - Test hygiene fixes in `OutputPreview.test.tsx` (populate `frozenSnapshot` in same-slide freeze test), `OutputsAndGeneralSection.test.tsx` (3rd `listModels` response to assert revert to `Off`), and `MediaBrowser.test.tsx` (valid `MediaInfo` fixture).
- **Fixes applied:** Updated `AudioSection.tsx` Group 2 `visible` to `show('live-transcription-backend') || show('live-retrieval-quality') || show('live-suggestion-auto-agenda')` + added `AudioSection.test.tsx` regression test, pinned `(i)` `InfoTooltip side="left"` beside right-side controls in all 6 remaining files, and fixed all 3 test assertions.

### Iteration 5 (`3be4e536`, `63a00b76`) — `PASS` (Final Gate)
- Both independent reviewers returned **PASS** across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`).
- **Observed gates:**
  - `npm run typecheck`: **PASS** (0 errors).
  - `npm run lint`: **PASS** (0 errors; 1 pre-existing warning in untouched `src/renderer/src/App.tsx:1001`).
  - Targeted Jest (`--runInBand --no-coverage`): **PASS** (`12/12` suites, `77/77` tests passed in Reviewer 1; `11/11` suites, `77/77` tests passed in Reviewer 2).
  - Full `npm test -- --no-coverage` (Reviewer 2): `494/499` suites passed (`3108/3114` tests); 1 pre-existing Windows `EPERM` symlink failure in `tests/unit/shared/lyricFollowingReplay.test.ts:790` and 4 parallel-contention 5000ms timeouts that all passed 100% standalone.

## Completion Summary

- **Media Browser Chrome (`MediaBrowser.tsx`):** Consolidated header to two bars by moving `ArrowLeft` (`Go up one folder`), `Root`, `/ <folder>` (`media-current-folder`), `Missing (N)`, `New Folder`, `Import File`, and `Audio Channels` onto the right of the category tabs bar (`min-w-[160px] flex-1` + `flex-wrap`, `PANE_DENSITY_CLASS.labelVisible`, `aria-label`, `title`, `disabled:cursor-default`), keeping `QuickAccessStrip` as Bar 2.
- **Settings Chrome & Copy (`SettingsSectionChrome.tsx`, `GeneralSection.tsx`, `MediaSection.tsx`, `OutputsSection.tsx`, `AudioSection.tsx`, `AccountSection.tsx`, `LocalControlSection.tsx`, `MidiControlPanel.tsx`, `LightingControlPanel.tsx`, `TimecodeCuesPanel.tsx`, `AutomationWorkspacePanel.tsx`, `ShortcutsSection.tsx`):**
  - Added `SettingsGroup` (`gap-md` intra-group, `gap-xl` inter-group via `SettingsSectionChrome`, `empty:hidden`, explicit `visible={...}` predicates aligned with `settingsSearch.ts`). Note: widened `SettingsSectionChrome` inter-group gap from the design review's `gap-lg` to `gap-xl` for clearer visual separation, and used `min-w-[160px] flex-1` + `flex-wrap` in `MediaBrowser.tsx` instead of `min-w-0` + `shrink-0` to avoid tab crushing at narrow widths.
  - Aligned `(i)` `InfoTooltip` icons consistently on the right rail (`side="left"`) beside controls across all sections, and masked `deterministic-parser` behind `Off` (with `Disable` toast `"Local AI Assistant disabled."`) on Local AI Assistant.
  - Rewrote technical tooltips (`Dual-Pass ASR`, `VAD tuning`, `2-bit rate`, `metadata sidecar`, `integration.ndi`, `outputs.stage.multiProfile`, etc.) into concise plain-language operator copy.
- **Freeze Output Indicators (`OutputPreview.tsx`):** Removed `data-testid="live-frozen-badge"` and the `Frozen` corner overlay while retaining the sky-blue border/dot, Direct Live `Audience Frozen` / `STAGING` indicators, and `frozen-unfreeze-actions`.
- **Tests:** Updated `OutputPreview.test.tsx`, `MediaBrowser.test.tsx`, `OutputsAndGeneralSection.test.tsx`, `AudioSection.test.tsx`, `LocalControlAndShortcutsSection.test.tsx`, and added `SettingsSectionChrome.test.tsx`.
