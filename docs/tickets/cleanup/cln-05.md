### CLN-05 — Harden Electron window security & `local-file://` protocol

**Epic:** Consolidation & Clean-up (Wave 1)
**Status:** Not started
**Blocked by:** None
**Blocks:** None

### Background

1. `src/main/windowManager.ts:35,74-75` disables `webSecurity: false` and `sandbox: false` on `mainWindow` (and `sandbox: false` on `splashWindow`).
2. `src/main/localFileProtocol.ts:86-130` registers `local-file://` with `bypassCSP: true` and serves any readable file on disk without path allowlisting.
3. `src/main/index.ts:108-139` has unhandled fire-and-forget promises at boot and proceeds to `createWindow()` even if `ensureRendererOrigin()` fails.

### Proposal

- Remove `webSecurity: false` and enable `sandbox` where preload permits.
- Restrict `local-file://` to known media/userData/app directories.
- Attach `.catch()` with diagnostic logging to boot-time service loads and handle `ensureRendererOrigin()` failure cleanly.

### Acceptance criteria

- [ ] `webSecurity: false` is removed and `local-file://` rejects arbitrary outside paths.
- [ ] Boot-time service errors are logged rather than unhandled.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit tests pass.
