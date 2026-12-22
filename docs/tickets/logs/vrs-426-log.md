# VRS-426 Log — Polish Live Transcript dock, Recent strip, Media Browser header, and rail spacing

## Design Review

**Date:** 2026-12-22
**Reviewer:** Independent `research` subagent (`fa8e68c1-f742-4b30-b6be-f7fbcd060bca`)
**Verdict:** Ready for implementation (single localized UI-polish PR; zero IPC, schema, or store changes).

### 1. Blast Radius

- `src/renderer/src/components/workspace/LiveTranscriptPanel.tsx` (lines 68–70, 79–85, 180–185, 221, 239): include `separateSuggestions` in `slim` so popping out `scripture-suggestions` collapses the dock via `transcript-height`; tighten 2-line ticker height/line-height/padding so 2 lines fit cleanly without clipping or scrollbar.
- `src/renderer/src/components/suggestions/SuggestionCardStrip.tsx` (lines 299–348): cap `Recent` at `10` total items (or compact popover overlay), place `All / Shown` inline, and replace wide `"✓ Shown"` text with a compact `Check` icon + accent border.
- `src/renderer/src/workspace/DockviewWorkspace.tsx` (lines 100–157): extend `WorkspaceActions` with `#media-browser-actions` when `activePanel?.id === 'media-browser'`.
- `src/renderer/src/components/workspace/MediaBrowser.tsx` (lines 1235–1346, 1480–1522): portal icon-only `Quick Access`, `New Folder`, and `Import File` actions (with `title` + `aria-label`) into `#media-browser-actions`, keeping category tabs single-row (`flex-nowrap overflow-x-auto`).
- `src/renderer/src/help/OperatorHelp.tsx` (lines 112–147): add comfortable vertical spacing between accordion rows and expanded steps.
- Left navigation rail component: locate before editing (not matched by `*Rail*`/`*Nav*` scan).

### 2. Duplication Check

- Reuse `WorkspaceActions` in `DockviewWorkspace.tsx` and the existing `createPortal` + `MutationObserver` pattern from `LiveTranscriptPanel.tsx`.
- Reuse `Button`, `Popover`, Phosphor icons (`Check`, `FolderPlus`, `UploadSimple`), and `QuickAccessStrip`.

### 3. Interface Proposal

- `LiveTranscriptPanel`: add `separateSuggestions` to `slim`; size `data-testid="live-transcript-body"` to match 2 lines + padding cleanly with zero clipping.
- `SuggestionCardStrip`: cap displayed `recentCards` to `10`, inline `All`/`Shown` filter, icon-only `Check` shown indicator (`aria-label="Shown"`).
- `DockviewWorkspace` & `MediaBrowser`: add `#media-browser-actions` slot and portal icon-only `Quick Access`, `New Folder`, and `Import File` controls with inline fallback when unportaled.
- `OperatorHelp` & left rail: adjust vertical padding/spacing.

### 4. Edge Cases & Failure Modes

- Narrow viewports: single-row scrolling category tabs + `shrink-0` header icons.
- 0 recent items / 0 shown items: `Recent` stays hidden when empty; `shownOnly` shows empty message cleanly.
- Popping out & re-docking suggestions restores prior dock height cleanly.
- Icon-only buttons retain `aria-label` and `title`.
- Unportaled renders (e.g. unit tests) fall back to inline rendering.

### 5. Test Plan

- Add focused component tests for `LiveTranscriptPanel` (2-line ticker + `separateSuggestions` collapse/restore), `SuggestionCardStrip` (10-item cap, inline `All`/`Shown`, icon-only shown indicator), and `MediaBrowser` (icon-only header controls & portal fallback).
- Run `npm run typecheck`, `npm run lint`, and `npm test`.

### 6. Scope Assessment

Clean as a single UI-polish PR; prerequisite is locating the left navigation rail component before editing.
