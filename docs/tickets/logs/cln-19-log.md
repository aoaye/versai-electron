# CLN-19 — Unify Agenda & Media Browser File Ingestion (Multi-Select & External Drag-and-Drop)

## Design Review

- **Reviewer:** Independent `self` subagent (`221557d9`)
- **Blast Radius:**
  - Existing IPC/preload (`src/main/ipc/handlers/fs.ts:36-47`, `src/preload/index.ts:12,15`, `src/shared/ipc/versaiApi.ts:182,185-187`) already expose `fs.selectFiles` (`multiSelections`) and `fs.getPathForFile`; `fs:selectFile` remains untouched for single-file callers.
  - New shared utility: `src/renderer/src/utils/fileIngestion.ts` (extension lists, filters, `classifyAgendaFile`, `isExternalFileDrag`, `extractDroppedFilePaths`).
  - Agenda ingestion & builders: `src/renderer/src/agenda/useAddToAgenda.ts`, `src/renderer/src/agenda/addToAgendaBuilders.ts`, `src/renderer/src/agenda/importDocumentToAgenda.ts`.
  - Components & wiring: `src/renderer/src/components/workspace/ServiceFlow.tsx`, `src/renderer/src/components/workspace/MediaBrowser.tsx`, `src/renderer/src/App.tsx`.
  - Tests: `tests/unit/utils/fileIngestion.test.ts`, `tests/unit/agenda/useAddToAgenda.test.tsx`, `tests/unit/components/ServiceFlow.drop.test.tsx`, plus existing `ServiceFlow.collapse.test.tsx` / `addToAgendaBuilders.test.ts` / `commitAgendaPlan.test.ts`.
- **Duplication Check:** Extracted `fileIngestion.ts` so `MediaBrowser.tsx`, `ServiceFlow.tsx`, and `useAddToAgenda.ts` share one `DataTransfer` path extraction, external-drag check, and file classification helper.
- **Key Edge Cases Addressed:**
  1. Call `captureCommitDeps()` inside the multi-file loop before each commit so sequential additions append rather than overwriting earlier items.
  2. Use a monotonic suffix in `buildPickedMediaAgendaItem` and `importDocumentToAgenda` so multiple files added within 1ms never collide on `Date.now()` IDs.
  3. Guard `onDragOver`/`onDrop` with `isExternalFileDrag(e.dataTransfer)` (`types.includes('Files')`) so internal `dnd-kit` reorder drags or empty drops never trigger OS drop handling or error toasts.
  4. Handle mixed drops (`media` + `document` + `unsupported`) cleanly by importing supported files in order and showing a non-blocking error toast for unsupported files or unresolved paths.
- **Test Plan:** Unit/component tests for `fileIngestion`, `useAddToAgenda` multi-select + mixed drops, and `ServiceFlow` OS file drop + `dnd-kit` non-interference; run `npm run typecheck`, `npm run lint`, and targeted Jest suites.

## Implementation Review

- **Reviewer 1 (`6560c478`, 7-Dimension Implementation Reviewer):** **PASS** across all 7 dimensions (UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency).
- **Reviewer 2 (`de21bda0`, Defect & Ingestion Boundary Reviewer):** **PASS** — verified `fileIngestion.ts` classification & `DataTransfer` path extraction, `useAddToAgenda.ts` sequential multi-select + fresh `captureCommitDeps()` per item, monotonic ID suffixes in `addToAgendaBuilders.ts` / `importDocumentToAgenda.ts`, `ServiceFlow.tsx` / `MediaBrowser.tsx` OS drop handling & `dnd-kit` non-interference.
- **Quality Gates Verified:**
  - `npm run typecheck` (`typecheck:node` + `typecheck:web`): **PASS** (0 errors).
  - `npm run lint`: **PASS** (0 errors; 1 pre-existing warning in untouched `src/renderer/src/App.tsx:905`).
  - Targeted Jest suites (`tests/unit/utils/fileIngestion.test.ts`, `tests/unit/agenda/`, `tests/unit/components/ServiceFlow.collapse.test.tsx`, `tests/unit/components/ServiceFlow.drop.test.tsx`): **PASS** (7/7 suites, 34/34 tests passed).

## Completion Summary

1. **Shared file ingestion utilities (`src/renderer/src/utils/fileIngestion.ts`):**
   - Extracted `AGENDA_MEDIA_EXTENSIONS`, `AGENDA_DOCUMENT_EXTENSIONS`, `AGENDA_MEDIA_FILTERS`, `AGENDA_DOCUMENT_FILTERS`, `classifyAgendaFile`, `isExternalFileDrag`, and `extractDroppedFilePaths` (wrapping `window.api.fs.getPathForFile` with `unresolvedCount` tracking).
2. **Multi-select pickers & OS file drop ingestion (`src/renderer/src/agenda/useAddToAgenda.ts`, `addToAgendaBuilders.ts`, `importDocumentToAgenda.ts`):**
   - Switched Agenda `media-file` and `document-file` pickers to `window.api.fs.selectFiles` (`multiSelections`) and processed selected files sequentially with fresh `captureCommitDeps()` per item.
   - Added `addDroppedFiles` to classify dropped files (`media` | `document` | `unsupported`), ingest valid files in order, and show a non-blocking `danger` toast for unsupported files.
   - Added monotonic counters (`pickedMediaCounter`, `importItemCounter`) so items added within the same millisecond receive unique IDs.
3. **Agenda & Media Browser drop-zone unification (`src/renderer/src/components/workspace/ServiceFlow.tsx`, `MediaBrowser.tsx`, `App.tsx`):**
   - Wired external OS drag-and-drop (`onDragOver`, `onDragLeave`, `onDrop`, `service-flow-drop-overlay`) onto `ServiceFlow.tsx` guarded by `isExternalFileDrag` so internal `dnd-kit` reordering is unaffected, connected to `addDroppedFiles` and `onDropUnresolved` in `App.tsx`.
   - Refactored `MediaBrowser.tsx` `handleDragOver` / `handleDrop` onto the shared `fileIngestion.ts` helpers.
4. **Tests:**
   - Added `tests/unit/utils/fileIngestion.test.ts`, `tests/unit/agenda/useAddToAgenda.test.tsx`, and `tests/unit/components/ServiceFlow.drop.test.tsx`.
