# VRS-063 — Crash Recovery Session Restore Log

## Summary

Detect unexpected shutdowns via a dirty-exit marker and offer Restore / Discard using VRS-062 autosave artifacts. Restore fully hydrates the prior service session (project, items, slides, live/preview, tab, panels).

## Key Changes

### Dirty-exit marker

- Index at `userData/crash-recovery.json`: `cleanExit`, `autosaveDir`, optional `projectName` / `savedAt` / `projectId`.
- Successful autosave writes call `markDirtyExit` (`cleanExit: false`).
- Graceful quit (`before-quit`) sets quitting + `markCleanExitSync` so the beforeunload flush cannot re-dirty the marker.

### Probe / discard IPC

- `project:autosave:probe` -> `probeAutosaveRecovery()`: if dirty and a readable snapshot exists (`current.json`, else `previous.json`), returns `needsRecovery` + summary/snapshot.
- `project:autosave:discard` -> `discardAutosaveRecovery()`: marks clean only; leaves autosave history files on disk.
- Preload: `probeAutosave` / `discardAutosave`.

### Restore / Discard dialog

- After settings load and before last-project / dashboard / new-project routing, App probes recovery.
- Dialog shows project name, saved time, and item count with Restore and Discard actions.

### Full session hydrate

- `buildSessionRestorePlan` / `applySessionRestore` apply project metadata, items, `slidesByItemId`, `activeId` / `liveId`, preview + live slides/ids, selected tab, panel states.
- Marks plan dirty (`hasUnsavedChanges`), then clears the dirty-exit marker so the session continues normally.

## How to verify

1. Open a project, edit until autosave writes; kill the app (Task Manager / force quit).
2. Relaunch — Restore / Discard dialog should appear with name, time, item count.
3. Restore — flow, slides, live/preview, and layout match the last autosave; plan shows unsaved.
4. Discard — normal startup; `.versai-autosave` history files remain.
5. Unit: `npx jest tests/unit/crashRecovery.test.ts tests/unit/autosaveProbe.test.ts tests/unit/restoreSession.test.ts`

## Out of scope

- `outputMode` in autosave snapshot (not in VRS-062 payload)
- Follow-on restore polish / related tickets — **VRS-064**, **VRS-065**
- Settings / dual persistence consolidation — remaining **VRS-083**
- Undo of slide payloads — **VRS-085**
