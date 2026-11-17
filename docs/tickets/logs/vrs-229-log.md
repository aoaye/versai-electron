# VRS-229 — Collapse left-stack panes and host the live transcript there

**Ticket:** VRS-229 | **Epic:** 3 | **Status:** In progress

## Design Review

**Date:** 2026-08-29 | **Tree:** workspace (no `.git` in this checkout)
**Verdict:** Proceed as scoped.

### Blast radius

| Module                                                           | Change                                                             |
| ---------------------------------------------------------------- | ------------------------------------------------------------------ |
| **New** `src/shared/leftPanelStack.ts`                           | ids, defaults, normalize, visible reorder                          |
| `src/shared/types.ts`                                            | `LeftPanelId`, `leftPanelCollapsed`                                |
| `src/renderer/src/stores/settingsStore.ts`                       | hydrate + `setLeftPanelCollapsed`; three-id order                  |
| `src/main/store.ts`                                              | defaults                                                           |
| `src/renderer/src/components/workspace/LeftPanelStack.tsx`       | collapse chrome, third pane, filter hide                           |
| `src/renderer/src/components/workspace/ServiceFlow.tsx`          | `collapsed` / `collapseControl`; hide body                         |
| `src/renderer/src/components/workspace/SongLibraryBrowser.tsx`   | same                                                               |
| `src/renderer/src/components/workspace/LiveTranscriptPanel.tsx`  | drag handle, collapse, hide body; drop `border-t`                  |
| `src/renderer/src/App.tsx`                                       | third render prop; host transcript in the left stack               |
| `src/renderer/src/components/workspace/OutputPreviewColumn.tsx`  | remove transcript sibling; keep diagnostics feed                   |
| `src/renderer/src/components/settings/sections/AudioSection.tsx` | copy: left stack, not output column                                |
| `src/shared/diagnostics.ts` + `PanelErrorBoundary.tsx`           | `transcription` error area                                         |
| Tests                                                            | normalize helpers, stack collapse, preview host, hide-without-stop |

Callers of `leftPanelOrder`: `LeftPanelStack`, `settingsStore.loadSettings` / `setLeftPanelOrder`,
legacy `localPreferences`. Callers of `LiveTranscriptPanel`: `App.tsx` (new), tests; remove
`OutputPreviewColumn`. `liveTranscriptVisible` callers: settings, AudioSection, LeftPanelStack
filter, LiveTranscriptPanel hide, existing tests.

### Duplication check

Reuse `QuickAccessStrip` header-caret collapse (not a new accordion primitive). Reuse
`liveTranscriptVisible` for full hide. Do not add a second transcript instance in the output
column. Do not nest `ResizablePanelGroup` inside `LeftPanelStack` (VRS-101 DnD conflict).

### Interface proposal

- `LeftPanelId`, `normalizeLeftPanelOrder`, `normalizeLeftPanelCollapsed`,
  `visibleLeftPanelOrder`, `applyVisibleLeftPanelReorder`
- `LeftPanelChrome { dragHandle, collapseControl, collapsed }`
- `SettingsState.leftPanelCollapsed` + `setLeftPanelCollapsed(id, collapsed)`
- Optional props on ServiceFlow / SongLibraryBrowser / LiveTranscriptPanel:
  `collapseControl?`, `collapsed?`

### Edge cases

- Stored two-id `leftPanelOrder` → append `live-transcript`.
- Unknown ids stripped.
- Reorder while transcript hidden preserves its slot via `applyVisibleLeftPanelReorder`.
- All three collapsed: headers only; no min-height fight.
- Collapse / hide must not call `transcription.stop`.
- `OutputPreviewColumn` still calls `useStabilizedTranscript` for diagnostics when the
  panel is collapsed or hidden.
- First-paint defaults: Agenda/Library expanded, transcript collapsed, `liveTranscriptVisible`
  true.

### Test plan

- Unit: normalize order/collapsed; visible reorder with a hidden transcript id.
- Component: `LeftPanelStack` collapse/expand, default-collapsed transcript, hide removes
  transcript pane only.
- `LiveTranscriptPanel`: collapsed hides body; EyeSlash still does not stop ASR.
- `OutputPreviewColumn`: does not render the transcript; preview stays mounted.
- `ServiceFlow`: collapsed hides the empty-state list, header remains.

### Split?

No. Collapse and relocating the transcript are one left-stack concern. Inner resize and
Dockview stay out of scope.
