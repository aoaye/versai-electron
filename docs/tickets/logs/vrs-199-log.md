# VRS-199 — Open and edit multiple songs independently

**Ticket:** VRS-199  
**Epic:** 36 — Multi-Document Workspace  
**Status:** In progress  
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
