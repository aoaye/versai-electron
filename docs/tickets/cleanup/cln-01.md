### CLN-01 — Fix project file path identity, template creation & unsaved-agenda data loss

**Epic:** Consolidation & Clean-up (Wave 1)
**Status:** Complete
**Blocked by:** None
**Blocks:** CLN-12
**Supersedes / Updates:** VRS-085, VRS-086, VRS-201

### Background

The project/agenda persistence layer has multiple data-loss and identity bugs:

1. `src/preload/index.ts:335` forwards only `(name, path)` for `project:create`, dropping `initialItems` and `initialSlidesData` passed by `App.tsx:1503` (breaking New Project templates).
2. `project:open` (`src/main/ipc/handlers/project.ts:106`) and `project:save` (`project.ts:170`) store `path.dirname(filePath)` in `metadata.path`, causing recent-project collisions, wrong-file opens, and shared `.versai-autosave` clobbering for any two projects in the same folder.
3. `useUnsavedChangesGuard` (`src/renderer/src/hooks/useUnsavedChangesGuard.ts:3-14`) ignores `hasUnsavedChanges` (Agenda/Project), so normal quit (`markCleanExitSync()`), project switch, or template apply silently drops unsaved agenda edits.
4. `useAutosaveSession` (`src/renderer/src/autosave/useAutosaveSession.ts:34-118`) marks clean boots dirty during `loadSettings()`, and `discardAutosaveRecovery()` (`src/main/autosaveService.ts:158-160`) leaves `documentRecovery` drafts in `current.json`/`previous.json`.
5. `app:importBackup` (`src/main/ipc/handlers/app.ts:113-141`) overwrites `database.db` without SQLite header/integrity checks or cache reset; `app:exportBackup` silently exports a 0-byte DB on read error.
6. `handleDuplicateItem` (`App.tsx:1301-1329`) strips all non-text `ProjectSlide` fields; `handleRemoveItem` leaks `slidesByItemId`; `onReorder`/undo/redo skip `setHasUnsavedChanges(true)`; `handleSaveTemplateSubmit` drops media `filePath` and `scriptureSelection`.

### Proposal

- Forward `(name, path, initialItems, initialSlidesData)` in `src/preload/index.ts` and `src/shared/ipc/versaiApi.ts`.
- Store canonical `.json` file path in `ProjectMetadata.path` (with backward-compatible handling for legacy directory paths), key `recentProjects` and `resolveAutosaveDir` by file path / `project.id`, and sanitize project filenames.
- Include `hasUnsavedChanges` in close/switch/template guards; gate `useAutosaveSession` until boot recovery settles; strip `documentRecovery` on `discardAutosaveRecovery()`.
- Validate SQLite header + `PRAGMA integrity_check` in `app:importBackup` and fail `app:exportBackup` on unreadable DB.
- Clone full `ProjectSlide` in `handleDuplicateItem`, clean up `slidesByItemId` on remove, mark dirty on reorder/undo/redo, and preserve media/scripture metadata in `TemplateItemSpec`.

### Acceptance criteria

- [ ] Creating a new project from a template preserves `initialItems` and `initialSlidesData`.
- [ ] Two projects saved in the same directory have distinct `metadata.path`, distinct `recentProjects` entries, and isolated `.versai-autosave` directories.
- [ ] Unsaved agenda changes prompt on quit / project switch / template apply, and boot-time settings hydration does not mark `crash-recovery.json` dirty.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit tests pass.

### Out of scope

- Linking Agenda items to Library resources (`CLN-12`).
- Retiring unused SQLite `services`/`service_items` tables (`CLN-15`).
