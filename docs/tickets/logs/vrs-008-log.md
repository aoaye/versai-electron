# VRS-008 — Add Auto Update Infrastructure Summary

## Summary of Changes

Implemented optional auto-update support for packaged Electron builds, with manual user control and persisted settings.

- Added `electron-updater` as a runtime dependency.
- Created `src/main/updateManager.ts` to manage update checks, downloads, and installation.
- Extended `src/main/store.ts` to persist `AppSettings` including the new `autoUpdate` flag.
- Added IPC routes in `src/main/ipcHandlers.ts` for `app:checkForUpdates`, `app:downloadUpdate`, `app:installUpdate`, and persisted settings.
- Exposed update APIs through the preload bridge in `src/preload/index.ts`.
- Added `Check for Updates...` to the Help menu in `src/main/menu.ts` with manual download/install dialogs.
- Migrated environment variable loading in `src/main/config.ts` from `import.meta.env` to `process.env` to ensure compatibility with Jest testing in CommonJS environment.
- Refactored `catch` blocks in `src/main/ipcHandlers.ts` from `any` to type-safe `unknown` to adhere to project linting rules.
- Created a new unit test suite `tests/unit/updateManager.test.ts` to cover update check, download, and installation functionality in both development and production packaged contexts.
- Updated IPC handler tests in `tests/unit/ipcHandlers.test.ts` to check registration of all new auto-update and settings handlers.

## Errors Faced and Overcoming Them

- **Auto update should not run in development**: The update manager returns a friendly message when the app is not packaged, preventing accidental update checks during development.
- **Persisted settings storage**: Expanded the existing electron-store schema to include `appSettings` without breaking the current window state store.
- **Jest syntax error with `import.meta`**: Resolved the `SyntaxError: Cannot use 'import.meta' outside a module` in tests by changing `import.meta.env` to `process.env` in the main process config.
- **Linter typescript-eslint rules**: Avoided implicit and explicit `any` usage in catch blocks and test mocks by using safe TypeScript type assertion (`as { isPackaged: boolean }`) and standard `unknown` error typing.

## Notes

- Auto-update remains disabled by default until the user enables it in settings.
- The publish URL in `electron-builder.yml` is still configured as a generic placeholder and should be updated with a real release feed for production deployments.
