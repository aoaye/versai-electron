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

## Implementation Review (iteration 2)

**Date:** 2026-09-01  
**Verdict:** PASS

All Bugbot findings resolved; CI green on PR #144.

## Completion Summary

VRS-198 establishes the Epic 36 multi-document workspace foundation without migrating real editors.

**Shared contracts:** `documentKinds`, `documentSession`, `documentPanels` (distinct from singleton `workspacePanels`), and `documentSessionSnapshot`. `workspaceLayoutSnapshot` now accepts optional `documentBindings` and `documentSessions`, rejects unknown document component keys and forbidden raw content fields.

**Store and adapters:** `DocumentWorkspaceStore` manages open/focus/dedup/dirty/close with stable session IDs and unsaved tokens. Fake song and slide-deck adapters implement `DocumentSessionAdapter` for contract tests. `commandRouter` routes Save/Close/Undo/Redo to the active session only.

**Dockview integration:** `documentPanelBridge` gates panel removal through async close decisions. `DockviewWorkspace` registers document panel components and calls `onBeforeDocumentPanelRemove`. `VersaiDockviewTab` shows document titles and close affordances for `doc-*` panels. `DocumentPanelHost` renders placeholder content until VRS-199/200 wire real editors.

**Issues resolved during review:** Placeholder/error sessions close without adapter backing; save command respects adapter failure; cancel restore preserves concurrent dirty state.

**PR:** [#144](https://github.com/aoaye/versai-electron/pull/144) merged. Real Song Editor and Slide Deck migration deferred to VRS-199/200; crash recovery and Preview/Live bridges to VRS-201.
