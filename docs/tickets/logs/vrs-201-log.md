# VRS-201 — Coordinate documents with Preview, Live, persistence, and recovery

**Ticket:** VRS-201  
**Epic:** 36 — Multi-Document Workspace  
**Status:** In progress  
**Updated:** 2026-09-01

---

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed — one ticket, two ordered phases (Preview/Live bridges, then recovery/reconciliation).

### Blast radius

| Area                | Paths                                                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Shared contracts    | `presentationSource.ts`, `documentSessionRecovery.ts`, `documentSessionSnapshot.ts`, `workspaceLayoutSnapshot.ts`, `AutosaveSession` |
| Presentation        | `presentationStore.ts`, `previewSlides.ts`, `goLiveSequences.ts`, `usePresentLive.ts`                                                |
| Document bridge     | `documentPresentationBridge.ts`, adapter recovery hooks, `documentWorkspaceStore.ts`                                                 |
| App / workspace     | `App.tsx`, `DockviewWorkspace.tsx`, `applyWorkspaceLayout.ts`, `reconcileDocumentWorkspace.ts`                                       |
| Autosave / recovery | `autosave/engine.ts`, `useAutosaveSession.ts`, `useAppBoot.ts`, main autosave/crash recovery                                         |
| Tests               | presentation, restore, document workspace, bridge, recovery, e2e go-live extensions                                                  |

### Duplication check

Extend `selectPreviewSlides` and `goLiveSequences`; keep `documentWorkspaceStore.buildSessionSnapshot` for descriptors only. Recovery drafts live in a separate artifact, not settings/layout JSON. Refactor App preview handlers into `documentPresentationBridge`.

### Edge cases

Focus must not change Preview/Live; present copies immutable live payload; stale preview when source edited; crash restores bounded dirty drafts with stable session IDs; layout reset prompts before discarding dirty sessions; missing resources become placeholders.

### Test plan

Unit: preview source, bridge, recovery round-trip, reconciliation ordering, adapter drafts. Integration: multi-doc preview/take isolation, crash restore, layout reset guard. Gates pass.

### Implementation phases

1. **Phase A:** Preview/Live source contracts, document preview/present actions, stale UI, decouple focus from preview selection.
2. **Phase B:** `DocumentSessionRecoverySnapshot`, autosave/discard wiring, Dockview binding capture, `reconcileDocumentWorkspace`, layout-reset dirty guard.

---

## Implementation Review (iteration 1)

**Date:** 2026-09-01  
**Verdict:** CHANGES_REQUIRED → fixed in iteration 2

Bugbot flagged layout-reset dirty guard ordering, recovery draft hydration, stable session IDs on restore, transient preview `resourceId`, document song preview race, scripture slide preservation, and crash-restore preview rebuild. All addressed before commit.

---

## Implementation Review (iteration 2)

**Date:** 2026-09-01  
**Verdict:** PASS

**Evidence:** `npm run typecheck` 0 errors; `npm run lint` clean; `npm test` 1840 passed.

---

## Completion Summary

VRS-201 wires explicit Preview/Live source tracking and bounded document recovery into the multi-document workspace.

**Preview/Live bridges:** `presentationSource.ts` defines preview/live descriptors. `presentationStore` tracks `previewSource` and `liveTakenFrom`; `goLive()` / take sequences call `recordLiveTake()`. `documentPresentationBridge.ts` routes library song/deck/scripture and document-session previews without coupling tab focus to Preview/Live. `OutputPreview` shows a stale-source banner with refresh. Read-only deck panels no longer mirror document selection as Live.

**Persistence:** Autosave captures `previewSource`, `activeDocumentSessionId`, enriched layout (`documentBindings` + `documentSessions`), and bounded `documentRecovery`. Crash restore hydrates preview from source when agenda preview is empty, reconciles sessions with stable IDs, and applies recovery draft payloads.

**Workspace:** Layout reset confirms first, then prompts to close dirty documents. Dockview capture enriches layout snapshots at persist time.

**Tests:** Unit coverage for presentation source, recovery bounds, bridge stale detection, reconciliation guard, restore metadata, autosave snapshot fields, and live-take recording.
