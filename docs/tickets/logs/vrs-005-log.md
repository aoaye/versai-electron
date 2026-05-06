# VRS-005 — Create Main Application Window Summary

## Summary of Changes

Implemented the primary operator workspace window with restoreable size, state persistence, and a premium splash screen.

- Created `src/main/windowManager.ts` to encapsulate window lifecycle and state using `electron-store`.
- Modified `src/main/index.ts` to manage the transition from splash to main window.
- Added `src/renderer/splash.html` with CSS animations for a premium feel.
- Added `src/renderer/src/ipc.ts` and updated `src/renderer/src/App.tsx` to handle the readiness signal.
- Configured `electron.vite.config.ts` to bundle multiple entry points.
- Installed `zustand` for state management and adjusted `electron-store` version for compatibility.
- Implemented **Jest unit tests** for store logic and **Playwright e2e tests** for window lifecycle and persistence.

## Errors Faced and Overcoming Them

- **TypeError: Store is not a constructor**: Caused by `electron-store` v11 being ESM-only in a CJS main process. Resolved by downgrading to `electron-store@8.1.0`.
- **TypeError: electron.join is not a function**: Incorrect import of `join` from `electron` instead of `path`. Fixed the import statement.
- **ERR_FILE_NOT_FOUND for splash.html in dev**: The splash file wasn't being picked up by `loadFile` in dev mode because `out/renderer` doesn't exist during dev. Fixed by loading it via the Vite dev server URL (`http://localhost:5173/splash.html`).
