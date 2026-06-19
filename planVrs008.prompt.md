## Plan for VRS-008

We will implement optional auto-update infrastructure in the Electron main process, with the updater disabled by default and a manual `Check for Updates...` flow.

### What to do

1. Add `electron-updater` to `package.json`
2. Persist app settings in `src/main/store.ts`, with `autoUpdate: false` default
3. Create `src/main/updateManager.ts` to wrap `autoUpdater`
4. Add IPC handlers for manual update actions in `src/main/ipcHandlers.ts`
5. Expose update APIs via `src/preload/index.ts` and `src/shared/types.ts`
6. Add a `Check for Updates...` menu item in `src/main/menu.ts`
7. Add tests for settings persistence and update manager behavior
8. Document the result in `docs/tickets/logs/vrs-008-log.md`

### Success criteria

- updater is available and only activates in packaged builds
- no automatic update check on startup
- manual update flow works from menu / IPC
- `autoUpdate` persists across restarts
- ticket log is added after completion
