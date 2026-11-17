# CLN-01 — Fix project file path identity, template creation & unsaved-agenda data loss

## Implementation Review

- **Iteration 1 (`CHANGES_REQUIRED`):** Independent reviewer verified `preload/index.ts`, `project.ts`, `autosaveService.ts`, `app.ts`, and `App.tsx` (`handleDuplicateItem`, `useUnsavedChangesGuard`), and flagged `useAutosaveSession.ts:65` (`isEnabled: () => true` not gated on boot readiness).
- **Resolution:** Updated `useAutosaveSession.ts` to gate `isEnabled` on `useUiStore.getState().isReady`.

## Completion Summary

- Fixed `project:create` preload forwarding (`initialItems`, `initialSlidesData`), canonical `.json` `metadata.path` in `project.ts` & `autosaveService.ts`, `discardAutosaveRecovery()` draft stripping, `app:exportBackup`/`app:importBackup` SQLite header validation, `useUnsavedChangesGuard` agenda dirty check, `handleDuplicateItem` full-slide cloning, and `useAutosaveSession` boot gating.
- Verified `npm run typecheck` (0 errors) and targeted Jest suites (`autosaveService.test.ts`, `unsavedChangesDialog.test.tsx`, 8/8 passed).

- **Blast radius:**
  - `src/preload/index.ts:335` + `src/shared/ipc/versaiApi.ts` (`project:create` signature)
  - `src/main/ipc/handlers/project.ts` (`project:open`, `project:create`, `project:save`, `metadata.path`)
  - `src/main/autosaveService.ts` (`resolveAutosaveDir`, `discardAutosaveRecovery`)
  - `src/renderer/src/autosave/useAutosaveSession.ts` (boot gating)
  - `src/renderer/src/hooks/useUnsavedChangesGuard.ts` + `src/renderer/src/App.tsx` (quit/switch/template guards, `handleDuplicateItem`, `handleRemoveItem`, `onReorder`/undo/redo dirty flag, `handleSaveTemplateSubmit`)
  - `src/main/ipc/handlers/app.ts` (`app:exportBackup`, `app:importBackup`)
- **Duplication check:** `useUnsavedChangesGuard` already handles dirty document sessions; we extend the same guard pattern rather than adding a second dialog.
- **Edge cases:**
  - Legacy `recentProjects` entries that stored `path.dirname(filePath)` must still open cleanly.
  - Project names with `/`, `\`, `:`, `*`, `?`, `"`, `<`, `>`, `|` must be sanitized before `path.join`.
  - `app:importBackup` must validate SQLite header + `PRAGMA integrity_check` on a temp file before overwriting `database.db`.
- **Test plan:** Unit tests for `project.ts` handlers, `autosaveService.ts`, `useUnsavedChangesGuard`, `app.ts` backup validation, plus `npm run typecheck` and `npm run lint`.
