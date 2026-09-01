# VRS-199 — Open and edit multiple songs independently

**Ticket:** VRS-199  
**Epic:** 36 — Multi-Document Workspace  
**Status:** Complete  
**Updated:** 2026-09-01

---

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — migrate Song Editor onto VRS-198 session model with per-session Dockview panels, real song adapter, and routed entry points.

### Blast radius

| Area     | Paths                                                                                                 |
| -------- | ----------------------------------------------------------------------------------------------------- |
| Adapter  | `documents/songDocumentAdapter.ts`, `songDocumentController.ts`, `songDocumentSave.ts`, `registry.ts` |
| UI       | `SongDocumentPanel.tsx`, `DocumentPanelHost.tsx`                                                      |
| Dockview | `documentPanelDock.ts`, `DockviewWorkspace.tsx`, `documentPanelBridge.ts`, `commandRouter.ts`         |
| App      | `App.tsx` — remove singleton song editor state; route Library/Search/New Song                         |
| Store    | `documentWorkspaceStore.ts` — adopt resource, title updates                                           |
| Tests    | adapter, dock, multi-session interaction                                                              |

### Duplication check

Reuse existing `SongEditor`, `loadFullSong` hydration, and save IPC paths. Extract save orchestration from `handleSaveSong` into session-scoped helper.

### Edge cases

First-save resource adoption without changing session/panel ID; dirty close via existing unsaved dialog; deleted song → error placeholder; edit paths must not mutate Preview/Live.

### Test plan

Unit: song adapter load/save/dedup; dock panel reveal; command close cancels. Integration: two saved + two new sessions. Gates pass.

## Completion Summary

VRS-199 migrated the Song Editor onto the VRS-198 document session model.

**Adapter and panel:** `songDocumentAdapter`, `songDocumentController`, and `songDocumentSave` implement per-session load/save/undo/close. `SongDocumentPanel` mounts one `SongEditor` per Dockview `doc-*` tab.

**Dockview and App:** `documentPanelDock` adds/focuses document panels; `openSongDocument` / `openSongDocumentFromLibrary` route New Song, Library Edit, and Search Edit without mutating Preview/Live. Singleton `editingSong` / central `SongEditor` removed from `editor-viewer`.

**Close and commands:** Dirty-close uses the existing unsaved dialog per session; Ctrl+S routes to the active dirty song session. First save adopts `resourceId` without changing session/panel ID.

**PR:** [#145](https://github.com/aoaye/versai-electron/pull/145) merged.

**Deferred:** External revision conflict UI, batch close on layout reset/quit → follow-up with VRS-201.
