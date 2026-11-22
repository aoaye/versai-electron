# UI-19 Log — Compress Media Browser Vertical Chrome & Move Channel Topology Behind Advanced Mode

## Design Review

- **Status:** Approved (2026-11-22, Reviewer `ce90185b-644a-4f58-802a-08a5adcdb9b4`)
- **Blast Radius:**
  - `src/shared/types.ts` — add `advancedMode?: boolean` to `AppSettings`.
  - `src/main/store.ts` — add `advancedMode: false` to `appSettings` defaults.
  - `src/renderer/src/stores/settingsStore.ts` — add `advancedMode: boolean` (default `false`) and hydrate `res.data.advancedMode === true` in `loadSettings()`.
  - `src/renderer/src/components/settings/sections/GeneralSection.tsx` & `src/renderer/src/components/settings/settingsSearch.ts` — expose `Advanced / Production Mode` toggle and search index entry.
  - `src/renderer/src/components/audio/ChannelTopologyInspector.tsx` & `src/renderer/src/components/workspace/MediaTopologyAuditionPanel.tsx` — remove `'Inspecting'` badge, add optional `onClose?: () => void` with `×` close button (`data-testid="channel-topology-close"`).
  - `src/renderer/src/components/workspace/MediaBrowser.tsx` — remove unconditional inline `media-channel-topology-panel`; gate on-demand **"Audio Channels"** `Popover` behind `advancedMode || channelCount > 2`; compress top vertical chrome into 2 compact rows.
- **Key Decisions:**
  1. Reuse `<Popover>` for the on-demand **Audio Channels** drawer (`Escape` + outside-click + `×` close button), and also close `isAudioChannelsOpen` in `MediaBrowser`'s `Escape` scope handler if needed.
  2. Default `advancedMode` to `false` everywhere, while still surfacing **Audio Channels** automatically for multi-channel (`> 2`) files even when `advancedMode` is `false`.
  3. Compress Media Browser's top chrome into 2 compact rows (Row 1: categories + Audio Channels/Missing; Row 2: breadcrumbs/search/sort-filter + New Folder / Import File) using `PANE_DENSITY_CLASS` so thumbnails get maximum vertical space.
- **Test Plan:**
  - Update `tests/unit/components/ChannelTopologyInspector.test.tsx`, `tests/unit/settingsSearch.test.ts`, `tests/unit/components/OutputsAndGeneralSection.test.tsx`
  - Add `tests/unit/components/MediaBrowser.test.tsx`

## Implementation Review

### Iteration 1 — CHANGES_REQUIRED (2026-11-22, Independent Reviewer `a66a3f5c-37c0-43d8-ba88-832ec683dbbf`)
- **Finding:** Portaled Radix `<SelectContent>` inside `<Popover>` triggered outside-click / `Escape` dismissal when changing channel roles.
- **Resolution:** Updated `src/renderer/src/components/ui/Popover.tsx` to ignore pointer-downs inside `[data-radix-popper-content-wrapper], [role="listbox"]` and skip `Escape` dismissal when `event.defaultPrevented` or a portaled listbox is open; added a regression test in `tests/unit/components/MediaBrowser.test.tsx`.

### Iteration 2 — PASS (2026-11-22, Independent Reviewer `b7bae5ac-4742-468d-a9cf-b943601efe41`)
- **Dimensions:** UX (PASS), Correctness (PASS), Edge cases (PASS), Performance (PASS), Testing (PASS), Architecture (PASS), Consistency (PASS)
- **Verification:**
  - `npm run typecheck` — passed (0 errors)
  - `npx eslint` on all touched files — passed (0 errors, 0 warnings)
  - `npx jest tests/unit/components/ChannelTopologyInspector.test.tsx tests/unit/settingsSearch.test.ts tests/unit/components/OutputsAndGeneralSection.test.tsx tests/unit/components/MediaBrowser.test.tsx tests/unit/workspaceHeader.test.tsx` — 5/5 suites, 43/43 tests passed

## Completion Summary

- Added `advancedMode?: boolean` (default `false`) across `src/shared/types.ts`, `src/main/store.ts`, `src/renderer/src/stores/settingsStore.ts`, `src/renderer/src/components/settings/sections/GeneralSection.tsx`, and `src/renderer/src/components/settings/settingsSearch.ts`.
- Removed the `'Inspecting'` badge from `src/renderer/src/components/audio/ChannelTopologyInspector.tsx` and added an optional `onClose` callback with an `×` close button (`data-testid="channel-topology-close"`), forwarded via `src/renderer/src/components/workspace/MediaTopologyAuditionPanel.tsx`.
- Removed the unconditional inline `media-channel-topology-panel` from `src/renderer/src/components/workspace/MediaBrowser.tsx`, moved Channel Topology into an on-demand **Audio Channels** `<Popover>` gated by `advancedMode || channelCount > 2`, and compressed the Media Browser top chrome paddings (`px-sm py-[5px]` tabs, `py-3xs` navigation/search bars, `p-sm gap-xs` grid).
- Hardened `src/renderer/src/components/ui/Popover.tsx` so portaled Radix `<SelectContent>` menus do not prematurely close the popover.
- Added `tests/unit/components/MediaBrowser.test.tsx` and updated `ChannelTopologyInspector.test.tsx`, `OutputsAndGeneralSection.test.tsx`, and `settingsSearch.test.ts`.
