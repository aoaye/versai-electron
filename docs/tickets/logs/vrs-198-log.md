# VRS-198 — Define the multi-document workspace session model

**Ticket:** VRS-198  
**Epic:** 36 — Multi-Document Workspace  
**Status:** In progress  
**Updated:** 2026-09-01

---

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — introduce shared document session contracts, `DocumentWorkspaceStore`, fake song/deck adapters, command router, and Dockview close interception without migrating real editors (VRS-199/200/201).

### Blast radius

| Area          | Paths                                                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Shared schema | `documentKinds.ts`, `documentSession.ts`, `documentPanels.ts`, `documentSessionSnapshot.ts`; extend `workspaceLayoutSnapshot.ts` bindings |
| Store         | `documentWorkspaceStore.ts`, export from `stores/index.ts`                                                                                |
| Adapters      | `documents/types.ts`, `registry.ts`, `fake/*`, `commandRouter.ts`                                                                         |
| Dockview      | `documentPanelBridge.ts`, `DockviewWorkspace.tsx` close hook, `VersaiDockviewTab.tsx`                                                     |
| Tests         | Store, router, snapshot, bridge unit tests                                                                                                |

### Duplication check

Tool registry stays in `workspacePanels.ts`. Document panels use separate `documentPanels.ts` + `doc-{sessionId}` Dockview ids. Preview/Live remain in `presentationStore`.

### Interface proposal

- `DocumentSessionRecord`, `RestorableDocumentDescriptor`, `DocumentCloseDecision`
- `DocumentSessionAdapter` per kind; fake implementations for tests
- `DocumentWorkspaceStore`: open/focus/close transactions, saved-resource dedup
- `routeDocumentCommand`: Save/Close/Undo/Redo → active session only
- `onBeforeDocumentPanelRemove(panelId)` async gate on Dockview hide/close

### Edge cases

Dirty close → cancelled leaves panel; missing descriptor → placeholder session, not startup failure; layout rejects unknown document component keys and raw content fields.

### Test plan

Unit: store coexistence/dedup/dirty-close; command routing; snapshot normalize; bridge cancel. Gates: typecheck, lint, test.

## Implementation Review (iteration 1)

**Date:** 2026-09-01  
**Verdict:** CHANGES_REQUIRED → fixed

Bugbot findings addressed:

- Placeholder/error sessions close with `discarded` without calling adapter (no backing state).
- Save command checks adapter `save()` boolean before clearing dirty.
- Cancel/save-failure restore uses current session from store, not stale snapshot.

**Gates:** `npm run typecheck`, `npm run lint`, `npm test` — all pass (1813 tests).
