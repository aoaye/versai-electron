### CLN-19 — Unify Agenda & Media Browser File Ingestion (Multi-Select & External Drag-and-Drop)

**Epic:** Consolidation & Clean-up (Wave 6 — Post-UI Audit)
**Status:** Not started
**Blocked by:** None
**Blocks:** CLN-21

<!-- Do not create docs/tickets/logs/cln-19-log.md while Status is Not started.
Create it when design review begins and the ticket moves to In progress. -->

## Background

Adding files to the Agenda (`ServiceFlow.tsx`) and adding files to the Media Browser (`MediaBrowser.tsx`) currently use inconsistent capabilities:

1. Clicking `Add Media File…` or `Add Presentation / Document…` in the Agenda opens a single-file dialog, forcing operators to repeat the picker flow for every file.
2. External OS drag-and-drop (dragging media or presentation files from Windows Explorer / Finder) works in `MediaBrowser.tsx` but does not work when dropping onto the Agenda (`ServiceFlow.tsx`).

## Proposal

- Enable `multiSelections` in the Agenda media and presentation/document file pickers and process all selected paths in order.
- Add external OS file drag-and-drop (`onDragOver` / `onDrop`) onto the Agenda list in `ServiceFlow.tsx`, routing dropped media and presentation files through the same shared import/ingestion path used by `MediaBrowser.tsx` (including clear visual drop-zone feedback and unsupported-file error handling).
- Verify that menu labels with trailing ellipses (`Add Media File…`, `Add Presentation / Document…`) consistently correspond to actions that open a file picker/dialog.

## Implementation plan

1. Update the main-process file dialog IPC handler(s) used by Agenda media/presentation pickers to support `multiSelections` and return an array of paths (preserving backwards compatibility if needed).
2. Update `ServiceFlow.tsx` and its import handlers to ingest multiple picked files and add them sequentially to the Agenda.
3. Add OS file drop support to `ServiceFlow.tsx` (distinguishing OS `DataTransfer.files` drops from internal `dnd-kit` reorder drags) using the shared media/presentation import pipeline.
4. Add unit/component tests for multi-file picker ingestion and external OS file drops onto the Agenda.

## References

- `src/renderer/src/components/workspace/ServiceFlow.tsx:480-500` — Agenda Add Media / Add Presentation actions and drop container.
- `src/renderer/src/components/workspace/MediaBrowser.tsx` — existing external OS drag-and-drop file ingestion.
- `src/main/ipc/handlers/` — file open dialog handlers.

## Acceptance criteria

- [ ] Selecting multiple media files or multiple presentation/document files in the Agenda picker adds all selected files to the Agenda in order.
- [ ] Dragging one or more supported media or presentation files from the OS file manager onto the Agenda imports them and appends them to the Agenda without breaking internal `dnd-kit` reordering.
- [ ] Unsupported dropped files show a clear non-blocking error toast rather than failing silently.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit/component tests pass.

## Out of scope

- Media Browser toolbar/chrome density redesign → `UI-19`.
