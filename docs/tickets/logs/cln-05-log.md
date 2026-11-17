# CLN-05 — Harden Electron window security & `local-file://` protocol

## Completion Summary

- Removed `webSecurity: false` across all Electron `BrowserWindow`s (`windowManager.ts` and `workspacePopoutWindows.ts`) and enabled `sandbox: true` on `splashWindow`.
- Removed `bypassCSP: true` from `local-file://` scheme registration and added `isAllowedLocalMediaPath` extension allowlisting (`403 Forbidden` for non-media files) in `src/main/localFileProtocol.ts`.
- Added `.catch()` handlers to boot-time service loads and explicit failure handling for `ensureRendererOrigin()` in `src/main/index.ts`.
- Verified `npm run typecheck`, `tests/unit/utils/localFileUrl.test.ts`, and `tests/unit/windowBounds.test.ts`.

- **Blast radius:**
  - `src/main/windowManager.ts` (remove `webSecurity: false`, enable `sandbox: true` on `splashWindow`, check secondary windows)
  - `src/main/localFileProtocol.ts` (validate `local-file://` paths against allowed extensions & non-traversal, and restrict to userData / media / registered library roots)
  - `src/main/index.ts` (attach `.catch()` to boot-time service loads; handle `ensureRendererOrigin()` failure cleanly)
- **Edge cases:**
  - Users can import media files from anywhere on disk (e.g. `Documents`, `Videos`, `Downloads`, external drives) or from `userData/media` / `resources/`. Let's check how `mediaRepository` / `localFileProtocol` resolves media paths so we don't break imported user media!
- **Test plan:** `tests/unit/utils/localFileUrl.test.ts`, `tests/unit/windowBounds.test.ts`, `npm run typecheck`.
